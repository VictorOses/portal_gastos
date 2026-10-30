import React, { useEffect, useId, useRef, useState } from 'react';
import { formatCurrency, parseAmount } from '../lib/utils';

interface SharedSummaryProps {
  /** Total dos compartilhados (valor cheio) */
  total: number;
  /** Sua parte, já calculada pela API */
  mine: number;
  /** Sua parte em % (0–100) */
  percent: number;
  /** Resolve true quando salvou */
  onChangePercent: (percent: number) => Promise<boolean>;
}

const formatPercent = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;

const clamp = (value: number) => Math.min(Math.max(value, 0), 100);

/** Divisão dos gastos compartilhados: sua parte × outra pessoa. O % pode ser digitado ou arrastado na barra. */
export function SharedSummary({ total, mine, percent, onChangePercent }: SharedSummaryProps) {
  const inputId = useId();
  const [draft, setDraft] = useState(String(percent));
  const [error, setError] = useState('');
  // Valor "ao vivo" enquanto arrasta a barra; null = não está arrastando (vale o percent salvo)
  const [dragPercent, setDragPercent] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    setDraft(String(percent));
  }, [percent]);

  const other = Math.round((total - mine) * 100) / 100;
  const otherPercent = Math.round((100 - percent) * 100) / 100;
  const displayPercent = dragPercent ?? percent;

  /** Salva um valor já validado (arrasto, teclado), arredondado para número inteiro */
  const commit = async (value: number) => {
    const rounded = Math.round(clamp(value));
    setDraft(String(rounded));
    setError('');
    if (rounded !== percent && !await onChangePercent(rounded)) setDraft(String(percent));
  };

  /** Salva o que foi digitado no campo numérico (aceita casas decimais) */
  const save = async () => {
    const value = parseAmount(draft);
    if (isNaN(value) || value < 0 || value > 100) {
      setError('Use um valor entre 0 e 100.');
      return;
    }
    setError('');
    if (value !== percent && !await onChangePercent(value)) setDraft(String(percent));
  };

  const percentFromPointer = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return percent;
    const rect = track.getBoundingClientRect();
    return clamp(Math.round(((clientX - rect.left) / rect.width) * 100));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragPercent(percentFromPointer(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    setDragPercent(percentFromPointer(e.clientX));
  };

  const handlePointerUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    const value = percentFromPointer(e.clientX);
    setDragPercent(null);
    await commit(value);
  };

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); await commit(percent + step); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); await commit(percent - step); }
    else if (e.key === 'Home') { e.preventDefault(); await commit(0); }
    else if (e.key === 'End') { e.preventDefault(); await commit(100); }
  };

  return (
    <div className="px-4 py-3 border-b border-[#262626] space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-[11px] text-gray-400 font-bold uppercase">Sua parte ({formatPercent(percent)})</p>
          <p className="text-base font-bold font-display">{formatCurrency(mine)}</p>
          <p className="text-[11px] text-gray-400">entra no seu saldo</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-gray-400 font-bold uppercase">Outra pessoa ({formatPercent(otherPercent)})</p>
          <p className="text-base font-bold font-display text-gray-300">{formatCurrency(other)}</p>
          <p className="text-[11px] text-gray-400">não entra no seu saldo</p>
        </div>
      </div>

      {/* Área de toque maior que a barra visível, para caber o dedo no celular */}
      <div className="py-3 -my-3">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Sua parte nos gastos compartilhados"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(displayPercent)}
          aria-valuetext={formatPercent(displayPercent)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
          className="relative h-5 flex items-center cursor-grab active:cursor-grabbing touch-none select-none rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/60"
        >
          <div className="h-1.5 w-full bg-[#333] rounded-full overflow-hidden" aria-hidden="true">
            <div className="h-full bg-pink-500 rounded-full" style={{ width: `${clamp(displayPercent)}%` }} />
          </div>
          <div
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 bg-white border-2 border-pink-500 rounded-full shadow"
            style={{ left: `${clamp(displayPercent)}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="text-xs text-gray-400">Sua parte nos compartilhados</label>
        <div className="flex items-center gap-1">
          <input
            id={inputId}
            type="number"
            inputMode="decimal"
            min="0"
            max="100"
            step="1"
            aria-invalid={!!error}
            aria-describedby={error ? `${inputId}-erro` : undefined}
            className="w-20 bg-[#0a0a0a] border border-[#262626] rounded-lg px-2 py-1.5 text-sm text-right font-bold focus:outline-none focus:border-pink-500/60"
            value={draft}
            onChange={e => {
              setDraft(e.target.value);
              setError('');
            }}
            onBlur={save}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <span className="text-sm text-gray-400" aria-hidden="true">%</span>
        </div>
      </div>
      {error && <p id={`${inputId}-erro`} role="alert" className="text-xs text-rose-400">{error}</p>}
    </div>
  );
}
