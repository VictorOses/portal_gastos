import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronUp, Loader2, Plus, Search, Tag as TagIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { plain } from '../lib/question';
import { Tag } from '../types';

interface TagPickerProps {
  /** Todas as tags, em ordem alfabética (as excluídas só aparecem se forem a escolhida) */
  tags: Tag[];
  /** '' = sem tag */
  value: string;
  onChange: (tagId: string) => void;
  /** Cria a tag e devolve (null se deu erro, já avisado) */
  onCreate: (name: string) => Promise<Tag | null>;
  label?: string;
  /** Texto da opção vazia (num item de grupo, vazio = vale a do grupo) */
  emptyLabel?: string;
  /** Quantas vezes cada tag foi usada: as mais usadas aparecem primeiro */
  uses?: Map<string, number>;
}

/** Duas linhas de botões de 44px, com 6px entre elas */
const TWO_ROWS = 94;

const linkClass = "-my-3 min-h-[44px] px-1 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-ink transition-colors";

/**
 * Escolha de uma tag (ou nenhuma). Ocupa sempre no máximo duas linhas, com a escolhida e as mais usadas;
 * "Ver todas" abre a lista completa numa caixa de altura fixa, que rola por dentro e tem busca.
 */
export function TagPicker({ tags, value, onChange, onCreate, label = 'Tag', emptyLabel = 'Sem tag', uses }: TagPickerProps) {
  const groupName = useId();
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  /** Quantos botões cabem nas duas linhas */
  const [fitting, setFitting] = useState(Infinity);

  // A escolhida fica na frente, mas a ordem não muda sob o dedo: só quando o valor vem de fora (ex.: tag sugerida)
  const [first, setFirst] = useState(value);
  const picked = useRef<string | null>(null);
  useEffect(() => {
    if (picked.current !== value) setFirst(value);
  }, [value]);

  const options = tags.filter(t => t.active || t.id === value);
  const rank = (t: Tag) => (t.id === first ? Infinity : uses?.get(t.id) ?? 0);
  const search = plain(query);
  const shown = showAll
    ? options.filter(t => plain(t.name).includes(search))
    // Empate mantém a ordem alfabética
    : [...options].sort((a, b) => (rank(b) === rank(a) ? 0 : rank(b) - rank(a)));
  const order = shown.map(t => t.id).join();

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || showAll) return;
    const measure = () => {
      const chips = [...list.children] as HTMLElement[];
      const end = chips.findIndex(c => c.offsetTop - chips[0].offsetTop >= TWO_ROWS);
      setFitting(end === -1 ? Infinity : end);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [order, showAll]);

  const close = () => {
    setShowAll(false);
    setQuery('');
  };

  const pick = (id: string) => {
    onChange(id);
    if (showAll) {
      // De volta às duas linhas, com a escolhida na frente
      setFirst(id);
      close();
    }
    picked.current = id;
  };

  const create = async (name: string) => {
    if (!name.trim() || isSaving) return;
    setIsSaving(true);
    const created = await onCreate(name.trim());
    setIsSaving(false);
    if (created) {
      onChange(created.id);
      setNewName('');
      setIsCreating(false);
      close();
    }
  };

  const renderChip = (id: string, content: React.ReactNode, isHidden: boolean) => (
    <label
      key={id || 'none'}
      className={cn(
        "relative max-w-full inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border text-xs font-medium cursor-pointer transition active:scale-95 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/60",
        value === id
          ? "border-accent-solid bg-accent-solid text-on-accent"
          : "border-line text-soft hover:text-ink hover:border-edge",
        // Continua ocupando o lugar, para medir, mas não aparece nem recebe foco
        isHidden && "invisible",
      )}
    >
      <input type="radio" name={groupName} value={id} checked={value === id} onChange={() => pick(id)} className="sr-only" />
      {content}
    </label>
  );

  const firstChosen = !showAll && !!first && shown[0]?.id === first;
  const emptyIndex = firstChosen ? 1 : 0;
  const chips = shown.map((t, i) => renderChip(
    t.id,
    <><TagIcon className="w-3 h-3 shrink-0" aria-hidden="true" /><span className="truncate">{t.name}{!t.active && ' (excluída)'}</span></>,
    !showAll && (i < emptyIndex ? i : i + 1) >= fitting,
  ));
  if (!showAll || !search) chips.splice(emptyIndex, 0, renderChip('', emptyLabel, false));

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex items-center gap-3 mb-1.5">
        <span aria-hidden="true" className="text-xs font-semibold text-soft mr-auto">{label}</span>
        {showAll ? (
          <button type="button" onClick={close} className={linkClass}>
            <ChevronUp className="w-3 h-3" aria-hidden="true" />
            Mostrar menos
          </button>
        ) : (
          <>
            {fitting < options.length + 1 && (
              <button type="button" onClick={() => { setShowAll(true); setIsCreating(false); }} className={linkClass}>Ver todas ({options.length})</button>
            )}
            {!isCreating && (
              <button type="button" onClick={() => setIsCreating(true)} className={linkClass}>
                <Plus className="w-3 h-3" aria-hidden="true" />
                Nova tag
              </button>
            )}
          </>
        )}
      </div>

      <div className={cn(showAll && "border border-line rounded-2xl overflow-hidden")}>
        {showAll && (
          <div className="relative border-b border-line">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted" aria-hidden="true" />
            <input
              type="text"
              aria-label="Buscar tag"
              placeholder="Buscar tag"
              maxLength={30}
              className="w-full min-h-[44px] bg-canvas pl-9 pr-3 text-sm placeholder:text-muted focus:outline-none"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                // Enter escolhe a primeira, sem enviar o formulário; Esc só fecha a lista
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (search && shown[0]) pick(shown[0].id);
                }
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  close();
                }
              }}
            />
          </div>
        )}
        <div
          ref={listRef}
          className={cn("flex flex-wrap content-start gap-1.5", showAll ? "h-44 p-2 overflow-y-auto overscroll-contain" : "overflow-hidden")}
          style={showAll ? undefined : { maxHeight: TWO_ROWS }}
        >
          {chips}
          {showAll && shown.length === 0 && (
            <div className="w-full py-4 text-center space-y-2">
              <p className="text-xs text-muted">Nenhuma tag com esse nome.</p>
              <button type="button" onClick={() => void create(query)} disabled={isSaving} className="min-h-[44px] px-4 rounded-full bg-accent-solid text-on-accent text-xs font-bold disabled:opacity-50">
                Criar “{query.trim()}”
              </button>
            </div>
          )}
        </div>
      </div>

      {isCreating && !showAll && (
        <div className="flex items-center gap-1.5 mt-2">
          <input
            autoFocus
            aria-label="Nome da nova tag"
            placeholder="Nome da nova tag"
            maxLength={30}
            className="flex-1 min-w-0 min-h-[44px] bg-canvas border border-edge rounded-full px-4 text-xs focus:outline-none focus:border-accent"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => {
              // Enter cria a tag sem enviar o formulário do lançamento; Esc só cancela a criação
              if (e.key === 'Enter') {
                e.preventDefault();
                void create(newName);
              }
              if (e.key === 'Escape') {
                e.stopPropagation();
                setIsCreating(false);
              }
            }}
          />
          <button
            type="button"
            onClick={() => void create(newName)}
            disabled={isSaving || !newName.trim()}
            className="min-h-[44px] px-4 rounded-full bg-accent-solid text-on-accent text-xs font-bold disabled:opacity-50 flex items-center gap-1"
          >
            {isSaving && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
            Criar
          </button>
          <button type="button" onClick={() => setIsCreating(false)} className="min-h-[44px] px-2 text-xs text-muted hover:text-ink rounded-xl transition-colors">
            Cancelar
          </button>
        </div>
      )}
    </fieldset>
  );
}
