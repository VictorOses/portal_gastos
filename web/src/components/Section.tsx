import React, { useEffect, useId, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, ChevronDown, Layers, Repeat, CreditCard as CardIcon, Tag as TagIcon, Search, Share2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, formatCurrency } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import { cardsOf, dayOf, monthKeyToDate } from '../lib/finance';
import { Category, Transaction, TransactionDraft, CreditCard, Tag } from '../types';
import { EditTransactionModal } from './EditTransactionModal';
import { CardThumb } from './CardThumb';

interface SectionProps {
  category: Category;
  items: Transaction[];
  monthKey: string;
  cards: CreditCard[];
  tags: Tag[];
  onCreateTag: (name: string) => Promise<Tag | null>;
  total: number;
  /** Texto curto no lugar da quantidade (ex.: "sua parte R$ 900,00") */
  meta?: string;
  isOpen: boolean;
  onToggle: () => void;
  /** Abre o formulário de novo lançamento já nesta categoria */
  onAddClick: () => void;
  /** Resolve true quando salvou; o formulário só fecha nesse caso */
  onUpdate: (id: string, draft: TransactionDraft) => Promise<boolean>;
  onRemove: (id: string) => void;
  /** Conteúdo extra no topo da seção aberta (ex.: divisão dos compartilhados) */
  summary?: React.ReactNode;
  /** Lançamento a abrir na edição assim que aparecer na lista (vindo da busca) */
  editRequestId?: string;
  onEditRequestHandled?: () => void;
}

/** Seção recolhível de uma categoria: fechada mostra só quantidade e total */
export function Section({
  category,
  items,
  monthKey,
  cards,
  tags,
  onCreateTag,
  total,
  meta,
  isOpen,
  onToggle,
  onAddClick,
  onUpdate,
  onRemove,
  summary,
  editRequestId,
  onEditRequestHandled,
}: SectionProps) {
  const fieldId = useId();
  const { label, icon: Icon, tileClass } = CATEGORIES[category];
  const isIncome = category === 'income';
  const bodyId = `${fieldId}-conteudo`;
  // Vazia e fechada vira uma linha fina com "+". Entradas não: é nela que se edita o salário
  const isSlim = items.length === 0 && !isOpen && !isIncome;

  // id do registro sendo editado
  const [editingId, setEditingId] = useState<string | null>(null);
  useEffect(() => {
    if (!editRequestId || !items.some(i => i.id === editRequestId)) return;
    setEditingId(editRequestId);
    onEditRequestHandled?.();
  }, [editRequestId, items, onEditRequestHandled]);
  // Grupos com os itens visíveis na lista
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Busca por descrição (só aparece quando há itens suficientes pra valer a pena)
  const [query, setQuery] = useState('');
  const SEARCH_THRESHOLD = 8;

  const sortedItems = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.date.localeCompare(a.item.date) || b.index - a.index)
    .map(({ item }) => item);

  const matchesQuery = (item: Transaction, q: string) =>
    item.description.toLowerCase().includes(q) || (item.items ?? []).some(i => i.description.toLowerCase().includes(q));

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sortedItems.filter(item => matchesQuery(item, q)) : sortedItems;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedItems, query]);

  const countLabel = items.length === 0
    ? 'nenhum registro'
    : `${items.length} ${items.length === 1 ? 'registro' : 'registros'}`;

  /** Monta um texto simples com os lançamentos da categoria, pra compartilhar ou copiar */
  const buildShareText = () => {
    const monthLabel = format(monthKeyToDate(monthKey), 'MMMM yyyy', { locale: ptBR });
    const linhas = sortedItems.map(item => {
      const data = dateLabel(item.date);
      const parcela = item.totalInstallments ? ` (${item.currentInstallment}/${item.totalInstallments})` : '';
      return `• ${item.description}${parcela} — ${data} — ${formatCurrency(item.value)}`;
    });
    return [
      `${label} — ${monthLabel}`,
      ...(linhas.length > 0 ? linhas : ['Nenhum lançamento.']),
      `Total: ${formatCurrency(total)}`,
    ].join('\n');
  };

  const share = async () => {
    const text = buildShareText();
    if (navigator.share) {
      try {
        await navigator.share({ text, title: `${label} — Portal de Gastos` });
      } catch {
        // Usuário cancelou o compartilhamento; não é um erro
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copiado!', { description: 'Cole onde quiser compartilhar.' });
    } catch {
      toast.error('Não foi possível copiar.');
    }
  };

  const tagName = (id?: string) => (id ? tags.find(t => t.id === id)?.name : undefined);

  /** Tag como etiqueta (texto + ícone, não depende de cor) */
  const renderTag = (name: string) => (
    <span className="inline-flex items-center gap-1 px-1.5 rounded-md bg-ink/5 border border-ink/10 text-soft">
      <TagIcon className="w-3 h-3" aria-hidden="true" />
      <span className="sr-only">Tag: </span>{name}
    </span>
  );

  const toggleExpanded = (id: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const editingItem = editingId ? items.find(i => i.id === editingId) ?? null : null;

  /** Nos fixos só o dia importa; nas outras categorias, a data */
  const dateLabel = (date: string) => CATEGORIES[category].dayOnly ? `dia ${dayOf(date)}` : format(parseISO(date), 'dd/MM');

  const renderCard = (cardId: string) => {
    const card = cards.find(c => c.id === cardId);
    return (
      <span className="inline-flex items-center gap-1.5">
        {card ? <CardThumb name={card.name} size="sm" /> : <CardIcon className="w-3 h-3" aria-hidden="true" />}
        {card?.name ?? 'Cartão removido'}
      </span>
    );
  };

  const renderRow = (item: Transaction) => {
    const groupItems = item.items ?? [];
    const isGroup = groupItems.length > 0;
    const isExpanded = expanded.has(item.id);
    const usedCards = cardsOf(item);
    // A linha só mostra o cartão se tudo estiver nele; senão, cada item mostra o seu ao abrir o grupo
    const cardsInItems = usedCards.length > 1;
    const rowCard = cardsInItems ? undefined : usedCards[0];
    const listId = `${fieldId}-${item.id}-itens`;

    return (
      <motion.div
        key={item.id}
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 10 }}
        className="rounded-xl hover:bg-raised transition-colors"
      >
        <div className="group flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setEditingId(item.id)}
            aria-label={`Editar ${item.description}`}
            className="flex flex-col items-start min-w-0 flex-1 p-2 text-left rounded-xl"
          >
            <span className="text-sm font-medium truncate max-w-full">
              {item.description}
              {item.totalInstallments && (
                <span className="ml-2 text-xs text-muted">
                  ({item.currentInstallment}/{item.totalInstallments})
                </span>
              )}
            </span>
            <span className="text-xs text-muted flex items-center gap-1.5 flex-wrap">
              <time dateTime={item.date}>{dateLabel(item.date)}</time>
              {tagName(item.tagId) && renderTag(tagName(item.tagId)!)}
              {isGroup && (
                <>
                  <span aria-hidden="true">•</span>
                  <Layers className="w-3 h-3" aria-hidden="true" />
                  {groupItems.length} {groupItems.length === 1 ? 'item' : 'itens'}
                </>
              )}
              {item.recurring && (
                <>
                  <span aria-hidden="true">•</span>
                  <Repeat className="w-3 h-3" aria-hidden="true" />
                  <span title="Copiado para os próximos meses">repete todo mês</span>
                </>
              )}
              {rowCard && (
                <>
                  <span aria-hidden="true">•</span>
                  {renderCard(rowCard)}
                </>
              )}
            </span>
          </button>
          <div className="flex items-center shrink-0 pr-1">
            <span className={cn("text-sm font-bold mr-1 tabular-nums", isIncome ? "text-ok" : "text-ink")}>
              {formatCurrency(item.value)}
            </span>
            {isGroup && (
              <button
                type="button"
                onClick={() => toggleExpanded(item.id)}
                aria-expanded={isExpanded}
                aria-controls={listId}
                aria-label={isExpanded ? `Esconder itens de ${item.description}` : `Ver itens de ${item.description}`}
                title={isExpanded ? 'Esconder itens' : 'Ver itens'}
                className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/10 transition-colors"
              >
                <ChevronDown className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-180")} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingId(item.id)}
              aria-label={`Editar ${item.description}`}
              title="Editar"
              className="hidden sm:flex w-11 h-11 items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/10 transition-all"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={`Excluir ${item.description}`}
              title="Excluir"
              className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-bad hover:bg-bad/10 transition-all"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isGroup && isExpanded && (
          <ul id={listId} aria-label={`Itens de ${item.description}`} className="ml-4 mr-2 mb-2 pl-3 border-l border-line space-y-1">
            {groupItems.map(groupItem => {
              const itemCard = groupItem.cardId ?? item.cardId;
              return (
                <li key={groupItem.id} className="flex items-center justify-between gap-2 text-xs py-1">
                  <span className="flex items-center flex-wrap gap-x-2 gap-y-1 min-w-0">
                    <time dateTime={groupItem.date} className="text-muted shrink-0 tabular-nums">
                      {dateLabel(groupItem.date)}
                    </time>
                    <span className="text-soft truncate">{groupItem.description}</span>
                    {tagName(groupItem.tagId) && <span className="text-xs shrink-0">{renderTag(tagName(groupItem.tagId)!)}</span>}
                    {cardsInItems && <span className="flex text-muted shrink-0">{itemCard ? renderCard(itemCard) : 'Sem cartão'}</span>}
                  </span>
                  <span className="text-soft tabular-nums shrink-0">{formatCurrency(groupItem.value)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </motion.div>
    );
  };

  return (
    <section aria-label={label} className={cn(
      "border rounded-2xl overflow-hidden transition-colors",
      isSlim ? "bg-canvas border-dashed" : "card-elevated bg-surface",
      isOpen ? "border-accent/40" : "border-line",
    )}>
      <div className="flex items-center">
      {/* data-hold: segurar aqui liga o modo de organizar (SortableItem) */}
      <h3 data-hold className="flex-1 min-w-0 select-none [-webkit-touch-callout:none]">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls={bodyId}
          className={cn(isSlim ? "min-h-[48px] py-1.5 pl-[18px]" : "min-h-[68px] py-3 pl-3.5", "w-full pr-3 flex items-center gap-3 text-left hover:bg-raised/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70")}
        >
          {/* Selo com o ícone da categoria: a cor identifica, o nome em texto confirma */}
          <span className={cn("flex items-center justify-center shrink-0", isSlim ? "w-8 h-8 rounded-lg" : "w-10 h-10 rounded-xl", tileClass)} aria-hidden="true">
            <Icon className={isSlim ? "w-4 h-4" : "w-5 h-5"} />
          </span>
          <span className="flex-1 min-w-0">
            <span className={cn("block text-sm font-bold font-display truncate", isSlim && "text-soft")}>{label}</span>
            {isSlim
              ? <span className="sr-only">nenhum registro</span>
              : <span className="block text-xs text-muted truncate">{meta ?? countLabel}</span>}
          </span>
          {!isSlim && <>
          <span className={cn("font-bold font-display text-base tabular-nums", isIncome && "text-ok")}>
            {formatCurrency(total)}
          </span>
          <span className={cn("w-7 h-7 rounded-full bg-raised flex items-center justify-center shrink-0 transition-transform", isOpen && "rotate-180")} aria-hidden="true">
            <ChevronDown className="w-4 h-4 text-soft" />
          </span>
          </>}
        </button>
      </h3>
      {isSlim && (
        <button
          type="button"
          onClick={onAddClick}
          aria-label={`Adicionar em ${label}`}
          title={`Adicionar em ${label}`}
          className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl text-accent hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
      </div>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={bodyId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-line"
          >
            {summary}

            <div className="p-2 space-y-1">
              <div className="flex gap-1.5 mb-1">
                <button
                  type="button"
                  onClick={onAddClick}
                  className="flex-1 min-h-[44px] py-2.5 border border-dashed border-edge rounded-xl text-muted hover:text-ink hover:border-edge hover:bg-raised transition-all flex items-center justify-center gap-2 text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Adicionar em {label}
                </button>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void share()}
                    aria-label={`Compartilhar lançamentos de ${label}`}
                    title="Compartilhar"
                    className="shrink-0 w-11 min-h-[44px] flex items-center justify-center border border-dashed border-edge rounded-xl text-muted hover:text-ink hover:border-edge hover:bg-raised transition-all"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {items.length > SEARCH_THRESHOLD && (
                <div className="relative mb-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted" aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder={`Buscar em ${label.toLowerCase()}`}
                    aria-label={`Buscar lançamentos em ${label}`}
                    className="w-full bg-canvas border border-edge rounded-lg pl-9 pr-3 py-2 text-sm placeholder:text-muted focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
              )}

              <AnimatePresence initial={false}>
                {filteredItems.map(item => renderRow(item))}
              </AnimatePresence>

              {items.length === 0 && (
                <p className="py-4 text-center text-muted text-xs">Nenhum registro neste mês</p>
              )}
              {items.length > 0 && filteredItems.length === 0 && (
                <p className="py-4 text-center text-muted text-xs">Nenhum lançamento encontrado para "{query}"</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <EditTransactionModal
        transaction={editingItem}
        category={category}
        monthKey={monthKey}
        cards={cards}
        tags={tags}
        onCreateTag={onCreateTag}
        onClose={() => setEditingId(null)}
        onUpdate={onUpdate}
      />
    </section>
  );
}
