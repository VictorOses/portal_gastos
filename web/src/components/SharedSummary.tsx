import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { formatCurrency, parseAmount } from '../lib/utils';

interface SharedSummaryProps {
  /** Total dos compartilhados (valor cheio) */
  total: number;
  /** Sua parte, já calculada pela API */
  mine: number;
  /** Sua parte em % (0–100) */
  percent: number;
  /** Quem vê estes gastos no próprio app; ausente = ninguém */
  otherName?: string;
  /** Resolve true quando salvou */
  onChangePercent: (percent: number) => Promise<boolean>;
}

const formatPercent = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Divisão dos gastos compartilhados, em uma linha. A barra só aparece ao tocar em Alterar, e nada muda antes de salvar. */
export function SharedSummary({ total, mine, percent, otherName, onChangePercent }: SharedSummaryProps) {
  const id = useId();
  /** null = fechado; senão, o % que está sendo escolhido */
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isEditing = draft !== null;
  const typed = isEditing ? parseAmount(draft) : percent;
  const isValid = typed >= 0 && typed <= 100;
  const shownPercent = isValid ? typed : percent;
  const shownMine = isEditing ? Math.round(total * shownPercent) / 100 : mine;

  const save = async () => {
    if (!isValid || isSaving) return;
    if (typed !== percent) {
      setIsSaving(true);
      const saved = await onChangePercent(typed);
      setIsSaving(false);
      if (!saved) return;
    }
    setDraft(null);
  };

  const renderPart = (label: string, partPercent: number, value: number, isMine: boolean) => (
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 text-xs text-muted">
        <span className={isMine ? "w-2 h-2 rounded-full bg-cat-shared" : "w-2 h-2 rounded-full bg-edge"} aria-hidden="true" />
        {label} {formatPercent(partPercent)}
      </span>
      <span className={isMine ? "block text-sm font-bold tabular-nums" : "block text-sm font-medium text-soft tabular-nums"}>{formatCurrency(value)}</span>
    </span>
  );

  return (
    <div className="px-4 py-2.5 border-b border-line">
      <div className="flex items-center gap-5">
        {renderPart('Você', shownPercent, shownMine, true)}
        {renderPart(otherName ?? 'Outra pessoa', round2(100 - shownPercent), round2(total - shownMine), false)}
        {!isEditing && (
          <button
            type="button"
            onClick={() => setDraft(String(percent))}
            aria-label="Alterar a divisão dos compartilhados"
            className="ml-auto -mr-2 min-h-[44px] px-2 text-xs font-bold text-accent hover:text-ink rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            Alterar
          </button>
        )}
      </div>

      {isEditing && (
        <div className="pt-1 pb-1 space-y-2" onKeyDown={e => e.key === 'Escape' && setDraft(null)}>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              aria-label="Sua parte nos gastos compartilhados"
              aria-valuetext={formatPercent(shownPercent)}
              className="flex-1 min-w-0 h-11 accent-cat-shared cursor-pointer"
              value={shownPercent}
              onChange={e => setDraft(e.target.value)}
            />
            <label htmlFor={`${id}-percent`} className="sr-only">Sua parte, em porcentagem</label>
            <input
              id={`${id}-percent`}
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              aria-invalid={!isValid}
              aria-describedby={isValid ? undefined : `${id}-erro`}
              className="w-16 min-h-[44px] bg-canvas border border-edge rounded-xl px-2 text-sm text-right font-bold focus:outline-none focus:border-cat-shared/60"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && void save()}
            />
            <span className="-ml-2 text-sm text-muted" aria-hidden="true">%</span>
          </div>
          {!isValid && <p id={`${id}-erro`} role="alert" className="text-xs text-bad">Use um valor entre 0 e 100.</p>}
          {otherName && <p className="text-xs text-muted">A parte de {otherName} muda junto, no app de {otherName}.</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={!isValid || isSaving}
              className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-accent-solid text-on-accent text-sm font-bold hover:bg-accent-solid-hover disabled:opacity-60 transition-colors"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              Salvar divisão
            </button>
            <button type="button" onClick={() => setDraft(null)} className="min-h-[44px] px-3 text-sm text-muted hover:text-ink rounded-xl transition-colors">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

