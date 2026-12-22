import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StickyNote, Pencil, Loader2, Check, ListChecks, ChevronDown, Trash2 } from 'lucide-react';
import { NOTE_MAX_LENGTH, Edit, addTask, cleanNote, continueTask, parseNote, toggleTask } from '../lib/note';
import { cn } from '../lib/utils';

/** A partir daqui a anotação aparece recolhida, com "Ver tudo" */
const LINES_SHOWN = 6;
const LONG_TEXT = 320;

interface MonthNoteProps {
  monthKey: string;
  /** Nome do mês exibido, ex.: "dezembro" */
  monthName: string;
  note?: string;
  /** Resolve true quando salvou. quiet = sem aviso na tela (marcar uma tarefa) */
  onSave: (note: string, quiet?: boolean) => Promise<boolean>;
}

const iconButtonClass = "shrink-0 w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";
const textButtonClass = "min-h-[44px] px-3 flex items-center gap-1.5 text-sm rounded-xl transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/** Anotação livre do mês, com tarefas que dá para marcar; não entra em nenhum cálculo. */
export function MonthNote({ monthKey, monthName, note, onSave }: MonthNoteProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  // Só no celular a anotação fica em uma linha; no computador está sempre aberta
  const [isOpen, setIsOpen] = useState(false);
  /** Texto já com a tarefa marcada, enquanto a API salva */
  const [pending, setPending] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const cursorRef = useRef<number | null>(null);

  // Fecha a edição ao trocar de mês (o rascunho de um mês não deve vazar pro outro)
  useEffect(() => {
    setIsEditing(false);
    setIsExpanded(false);
    setIsOpen(false);
    setPending(null);
  }, [monthKey]);

  // O campo cresce com o texto; e o cursor vai para a tarefa recém-criada
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight + 2}px`;
    if (cursorRef.current !== null) {
      input.focus();
      input.setSelectionRange(cursorRef.current, cursorRef.current);
      cursorRef.current = null;
    }
  }, [draft, isEditing]);

  const startEditing = () => {
    setDraft(note ?? '');
    cursorRef.current = (note ?? '').length;
    setIsEditing(true);
  };

  const apply = (edit: Edit) => {
    if (edit.text.length > NOTE_MAX_LENGTH) return;
    cursorRef.current = edit.cursor;
    setDraft(edit.text);
    // Texto igual não redesenha a tela: posiciona o cursor na hora
    if (edit.text === draft) {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(edit.cursor, edit.cursor);
      cursorRef.current = null;
    }
  };

  const save = async (text: string) => {
    if (isSaving) return;
    if (text === (note ?? '')) return setIsEditing(false);
    setIsSaving(true);
    const saved = await onSave(text);
    setIsSaving(false);
    if (saved) {
      setIsEditing(false);
      setIsOpen(true);
    }
  };

  const toggle = async (index: number) => {
    if (!note || pending !== null) return;
    const next = toggleTask(note, index);
    setPending(next);
    await onSave(next, true);
    setPending(null);
  };

  if (!isEditing && !note) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className="w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-dashed border-edge text-left hover:border-edge hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
      >
        <span className="w-9 h-9 rounded-xl bg-warn/10 text-warn flex items-center justify-center shrink-0">
          <StickyNote className="w-4 h-4" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">Anotar algo sobre {monthName}</span>
          <span className="block text-xs text-muted">Lembretes e contas a pagar, que você marca quando fizer</span>
        </span>
      </button>
    );
  }

  if (!isEditing) {
    const lines = parseNote(pending ?? note ?? '');
    const tasks = lines.filter(line => line.done !== undefined);
    const done = tasks.filter(line => line.done).length;
    const isLong = lines.length > LINES_SHOWN || (note ?? '').length > LONG_TEXT;
    const preview = lines.find(line => line.text.trim())?.text;
    const shown = isLong && !isExpanded ? lines.slice(0, LINES_SHOWN) : lines;

    return (
      <section aria-labelledby="month-note-title" className="card-elevated bg-surface border border-line rounded-2xl px-4 py-2.5 md:p-4">
        <div className="relative flex items-center gap-3">
          {/* No celular a linha inteira abre e fecha; o lápis fica por cima */}
          <button
            type="button"
            onClick={() => {
              setIsOpen(!isOpen);
              // Já abre inteira: "Ver tudo" logo em seguida seria um segundo toque à toa
              setIsExpanded(!isOpen);
            }}
            aria-expanded={isOpen}
            aria-controls="month-note-body"
            aria-label={`${isOpen ? 'Fechar' : 'Abrir'} anotações de ${monthName}`}
            className="md:hidden absolute -inset-x-2 -inset-y-1 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          />
          <span className="shrink-0 w-9 h-9 rounded-xl bg-warn/10 text-warn flex items-center justify-center">
            <StickyNote className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="flex-1 min-w-0">
            <h2 id="month-note-title" className="text-sm font-bold font-display text-ink">Anotações de {monthName}</h2>
            {tasks.length > 0 && (
              <p className={cn("text-xs", done === tasks.length ? "text-ok" : "text-muted")} aria-live="polite">
                {done === tasks.length ? 'Tudo feito' : `${done} de ${tasks.length} ${tasks.length === 1 ? 'feita' : 'feitas'}`}
              </p>
            )}
            {tasks.length === 0 && !isOpen && preview && <p className="md:hidden text-xs text-muted truncate">{preview}</p>}
          </div>
          <button type="button" onClick={startEditing} aria-label={`Editar anotações de ${monthName}`} title="Editar" className={cn(iconButtonClass, "relative md:-mr-2", !isOpen && "hidden md:flex")}>
            <Pencil className="w-4 h-4" aria-hidden="true" />
          </button>
          <ChevronDown className={cn("md:hidden shrink-0 w-4 h-4 text-soft transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
        </div>

        <div id="month-note-body" className={cn(!isOpen && "hidden md:block")}>
        <div className={cn("mt-2 text-sm text-ink", isLong && !isExpanded && "max-h-64 overflow-hidden")}>
          {shown.map(line => line.done === undefined ? (
            <p key={line.index} className="whitespace-pre-wrap break-words leading-relaxed min-h-[0.75rem]">{line.text}</p>
          ) : (
            <button
              key={line.index}
              type="button"
              role="checkbox"
              aria-checked={line.done}
              onClick={() => void toggle(line.index)}
              className="w-[calc(100%+1rem)] min-h-[44px] -mx-2 px-2 flex items-center gap-3 rounded-xl text-left hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <span className={cn(
                "shrink-0 w-5 h-5 rounded-md border flex items-center justify-center transition-colors",
                line.done ? "bg-ok border-ok text-on-status" : "border-edge",
              )}>
                {line.done && <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />}
              </span>
              <span className={cn("min-w-0 break-words", line.done && "line-through text-muted")}>{line.text}</span>
            </button>
          ))}
        </div>

        {isLong && (
          <button
            type="button"
            onClick={() => setIsExpanded(v => !v)}
            aria-expanded={isExpanded}
            className={cn(textButtonClass, "-ml-3 -mb-2 font-semibold text-accent hover:text-ink")}
          >
            {isExpanded ? 'Ver menos' : 'Ver tudo'}
            <ChevronDown className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-180")} aria-hidden="true" />
          </button>
        )}
        </div>
      </section>
    );
  }

  const left = NOTE_MAX_LENGTH - draft.length;
  return (
    <div className="card-elevated bg-surface border border-accent/40 rounded-2xl p-4 space-y-3">
      <label htmlFor="month-note-input" className="flex items-center gap-3 text-sm font-bold font-display text-ink">
        <span className="shrink-0 w-9 h-9 rounded-xl bg-warn/10 text-warn flex items-center justify-center">
          <StickyNote className="w-4 h-4" aria-hidden="true" />
        </span>
        Anotações de {monthName}
      </label>
      <textarea
        ref={inputRef}
        id="month-note-input"
        rows={3}
        maxLength={NOTE_MAX_LENGTH}
        placeholder="Ex.: pagar IPVA dia 10"
        aria-describedby="month-note-help"
        className="block w-full min-h-[96px] max-h-[50vh] bg-canvas border border-edge rounded-xl px-3 py-2.5 text-base sm:text-sm leading-relaxed placeholder:text-muted focus:outline-none focus:border-accent transition-colors resize-none"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void save(cleanNote(draft));
          } else if (e.key === 'Enter' && !e.shiftKey && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
            const edit = continueTask(draft, e.currentTarget.selectionStart);
            if (edit) {
              e.preventDefault();
              apply(edit);
            }
          } else if (e.key === 'Escape' && draft === (note ?? '')) {
            // Com texto novo, o Esc não joga nada fora: só o Cancelar
            setIsEditing(false);
          }
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          // Não tira o foco do campo: no celular o teclado continua aberto
          onMouseDown={e => e.preventDefault()}
          onClick={() => apply(addTask(draft, inputRef.current?.selectionStart ?? draft.length))}
          className={cn(textButtonClass, "border border-line bg-raised font-semibold text-ink hover:border-edge")}
        >
          <ListChecks className="w-4 h-4 text-warn" aria-hidden="true" />
          Adicionar tarefa
        </button>
        {left <= 200 && <span className={cn("text-xs tabular-nums", left <= 0 ? "text-bad" : "text-muted")}>Restam {left}</span>}
      </div>
      <p id="month-note-help" className="text-xs text-muted">Linhas com [ ] viram tarefas que você marca como feitas.</p>
      <div className="flex items-center gap-2 border-t border-line pt-3">
        {note && (
          <button type="button" onClick={() => void save('')} disabled={isSaving} aria-label="Remover anotações" title="Remover" className={cn(iconButtonClass, "-ml-2 hover:text-bad hover:bg-bad/10")}>
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        <button type="button" onClick={() => setIsEditing(false)} className={cn(textButtonClass, "ml-auto text-soft hover:text-ink")}>Cancelar</button>
        <button
          type="button"
          onClick={() => void save(cleanNote(draft))}
          disabled={isSaving}
          className={cn(textButtonClass, "px-5 font-bold bg-accent-solid hover:bg-accent-solid-hover text-on-accent")}
        >
          {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Salvar
        </button>
      </div>
    </div>
  );
}
