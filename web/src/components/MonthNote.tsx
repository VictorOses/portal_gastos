import { useEffect, useState } from 'react';
import { StickyNote, Pencil, Loader2, X } from 'lucide-react';
import { cn } from '../lib/utils';

const NOTA_TAMANHO_MAXIMO = 1000;

interface MonthNoteProps {
  monthKey: string;
  note?: string;
  /** Resolve true quando salvou */
  onSave: (note: string) => Promise<boolean>;
}

/** Anotação livre do mês (lembrete); não entra em nenhum cálculo. */
export function MonthNote({ monthKey, note, onSave }: MonthNoteProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(note ?? '');
  const [isSaving, setIsSaving] = useState(false);

  // Fecha a edição ao trocar de mês (o rascunho de um mês não deve vazar pro outro)
  useEffect(() => {
    setIsEditing(false);
  }, [monthKey]);

  const startEditing = () => {
    setDraft(note ?? '');
    setIsEditing(true);
  };

  const save = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const saved = await onSave(draft.trim());
    setIsSaving(false);
    if (saved) setIsEditing(false);
  };

  const clear = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const saved = await onSave('');
    setIsSaving(false);
    if (saved) setIsEditing(false);
  };

  if (!isEditing && !note) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className="w-full min-h-[44px] flex items-center gap-2 px-4 rounded-xl border border-dashed border-[#262626] text-sm text-gray-400 hover:text-white hover:border-[#404040] transition-colors"
      >
        <StickyNote className="w-4 h-4 shrink-0" aria-hidden="true" />
        Adicionar uma anotação para este mês
      </button>
    );
  }

  if (!isEditing) {
    return (
      <div className="card-elevated bg-[#141414] border border-[#262626] rounded-xl p-3.5 flex items-start gap-3">
        <StickyNote className="w-4 h-4 shrink-0 mt-0.5 text-yellow-400" aria-hidden="true" />
        <p className="flex-1 text-sm text-gray-200 whitespace-pre-wrap break-words min-w-0">{note}</p>
        <button
          type="button"
          onClick={startEditing}
          aria-label="Editar anotação do mês"
          className="shrink-0 p-1.5 -m-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="card-elevated bg-[#141414] border border-yellow-400/40 rounded-xl p-3.5 space-y-2">
      <label htmlFor="month-note-input" className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
        <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
        Anotação do mês
      </label>
      <textarea
        id="month-note-input"
        autoFocus
        rows={3}
        maxLength={NOTA_TAMANHO_MAXIMO}
        placeholder="Ex.: Pagar IPVA dia 10"
        className="w-full bg-[#0a0a0a] border border-[#262626] rounded-lg px-3 py-2 text-sm placeholder:text-gray-500 focus:outline-none focus:border-yellow-400 transition-colors resize-none"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') setIsEditing(false);
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-gray-500">{draft.length}/{NOTA_TAMANHO_MAXIMO}</span>
        <div className="flex items-center gap-2">
          {note && (
            <button
              type="button"
              onClick={clear}
              disabled={isSaving}
              className="min-h-[36px] px-3 text-xs text-rose-400 hover:text-rose-300 disabled:opacity-60 transition-colors rounded-lg flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Remover
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="min-h-[36px] px-3 text-xs text-gray-400 hover:text-white transition-colors rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={isSaving}
            className={cn(
              "min-h-[36px] px-4 text-xs font-bold bg-yellow-400 hover:bg-yellow-500 disabled:opacity-60 text-black rounded-lg transition-colors flex items-center gap-1.5"
            )}
          >
            {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
