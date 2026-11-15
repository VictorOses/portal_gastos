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
        className="w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-dashed border-zinc-700 text-sm text-gray-400 hover:text-white hover:border-zinc-500 hover:bg-raised transition-colors"
      >
        <span className="w-8 h-8 rounded-xl bg-raised flex items-center justify-center shrink-0">
          <StickyNote className="w-4 h-4" aria-hidden="true" />
        </span>
        Adicionar uma anotação para este mês
      </button>
    );
  }

  if (!isEditing) {
    return (
      <div className="card-elevated bg-surface border border-line rounded-2xl p-4 flex items-start gap-3">
        <span className="shrink-0 w-8 h-8 rounded-xl bg-accent/15 text-accent-soft flex items-center justify-center">
          <StickyNote className="w-4 h-4" aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-0.5">Anotação do mês</p>
          <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">{note}</p>
        </div>
        <button
          type="button"
          onClick={startEditing}
          aria-label="Editar anotação do mês"
          className="shrink-0 w-11 h-11 -my-2 -mr-2 flex items-center justify-center rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="card-elevated bg-surface border border-accent/40 rounded-2xl p-4 space-y-2">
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
        className="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors resize-none"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') setIsEditing(false);
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-gray-400">{draft.length}/{NOTA_TAMANHO_MAXIMO}</span>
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
              "min-h-[36px] px-4 text-xs font-bold bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-white rounded-lg transition-colors flex items-center gap-1.5"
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
