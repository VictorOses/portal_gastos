import { Fragment, useEffect, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ChevronRight, MessageCircleQuestion, Search, X } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import { api } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { CATEGORIES } from '../lib/categories';
import { monthKeyToDate } from '../lib/finance';
import { PERIODS, PeriodId, SortId, filterResult, highlightRanges, periodRange, sortHits } from '../lib/search';
import { cn, formatCurrency } from '../lib/utils';
import { CategoriaGasto, CreditCard, SearchHit, SearchResult, Tag } from '../types';
import { CardThumb } from './CardThumb';
import { ModalShell } from './ModalShell';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: CreditCard[];
  tags: Tag[];
  hideValues: boolean;
  /** Leva ao mês do lançamento e abre a edição dele */
  onOpenHit: (hit: SearchHit) => void;
  /** Abre a conversa "Pergunte ao app"; sem ela (servidor sem IA), o botão não aparece */
  onAsk?: () => void;
}

/** Lembra o período enquanto o app está aberto */
let lastPeriod: PeriodId = '12';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

const chipClass = (active: boolean) => cn(
  "shrink-0 min-h-[44px] px-3.5 flex items-center gap-2 rounded-full border text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70",
  active ? "bg-accent-solid border-accent-solid text-on-accent" : "border-line bg-raised text-ink hover:border-edge",
);
const chipRowClass = "flex gap-1.5 overflow-x-auto scrollbar-hide -mx-1 px-1 py-1";

/** Destaca as palavras buscadas */
function Highlight({ text, term }: { text: string; term: string }) {
  let end = 0;
  return (
    <>
      {highlightRanges(text, term).map(([from, to]) => {
        const before = text.slice(end, from);
        end = to;
        return <Fragment key={from}>{before}<mark className="bg-accent/35 text-ink rounded px-0.5">{text.slice(from, to)}</mark></Fragment>;
      })}
      {text.slice(end)}
    </>
  );
}

/** Busca de gastos em vários meses (lupa do cabeçalho). Só lê. */
export function SearchModal({ isOpen, onClose, cards, tags, hideValues, onOpenHit, onAsk }: SearchModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const inputRef = useRef<HTMLInputElement>(null);
  const periodsRef = useRef<HTMLDivElement>(null);
  const [term, setTerm] = useState('');
  const [period, setPeriod] = useState<PeriodId>(lastPeriod);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoriaGasto>();
  const [cardId, setCardId] = useState<string>();
  const [sort, setSort] = useState<SortId>('recent');

  const trimmed = term.trim();
  const { from, to } = periodRange(period);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // O período escolhido fica sempre à vista, no meio da fileira
  useEffect(() => {
    const row = periodsRef.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chosen) row.scrollLeft += chosen.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chosen.offsetWidth) / 2;
  }, [isOpen, period]);

  useEffect(() => {
    if (!isOpen || trimmed.length < MIN_CHARS) {
      setResult(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setError(null);
    const timer = window.setTimeout(() => {
      api.searchExpenses(trimmed, from, to)
        .then(r => { if (!cancelled) setResult(r); })
        .catch(e => { if (!cancelled) setError(e instanceof ApiError ? e.message : 'Não foi possível buscar agora. Tente de novo.'); });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, trimmed, from, to]);

  const choosePeriod = (id: PeriodId) => {
    lastPeriod = id;
    setPeriod(id);
  };

  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const cardName = (id?: string) => cards.find(c => c.id === id)?.name;
  const tagName = (id?: string) => tags.find(t => t.id === id)?.name;
  const matchedTag = tags.find(t => norm(t.name) === norm(trimmed));
  const suggestions = tags.filter(t => t.active).slice(0, 5).map(t => t.name);

  // Filtros só com o que apareceu na busca; um que sumiu com a nova busca deixa de valer
  const categoriesFound = [...new Set<CategoriaGasto>(result?.hits.map(h => h.category) ?? [])];
  const cardsFound = cards.filter(c => result?.hits.some(h => h.byCard.some(b => b.cardId === c.id)));
  const activeCategory = category && categoriesFound.includes(category) ? category : undefined;
  const activeCard = cardsFound.find(c => c.id === cardId);
  const view = result && filterResult(result, { category: activeCategory, cardId: activeCard?.id });

  const monthsCount = view?.byMonth.length ?? 0;
  // Média só dos meses em que houve gasto: quem usa o app há pouco tempo não divide por meses vazios
  const monthsWithSpending = view?.byMonth.filter(m => m.total > 0).length ?? 0;
  const maxMonth = Math.max(0, ...(view?.byMonth.map(m => m.total) ?? [0]));
  const monthLabel = (key: string, pattern = 'MMM') => format(monthKeyToDate(key), pattern, { locale: ptBR });
  const totalOf = (key: string) => view?.byMonth.find(m => m.monthKey === key)?.total ?? 0;

  const renderBody = () => {
    if (trimmed.length < MIN_CHARS) {
      return (
        <div className="text-sm text-muted">
          <p>Busque pela descrição, por um item de compra agrupada, por uma tag ou pelo valor.</p>
          <p className="mt-1">Dá para juntar palavras (<strong className="text-ink">uber aeroporto</strong>) ou digitar <strong className="text-ink">89,90</strong>.</p>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {suggestions.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTerm(s)}
                  className="min-h-[44px] px-4 rounded-full border border-line text-ink text-sm font-semibold hover:border-edge focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
    if (error) return <p className="text-sm text-bad py-6 text-center" role="alert">{error}</p>;
    // Resultado de outra busca ou de outro período não vale para esta
    if (!result || !view || result.term !== trimmed || result.from !== from || result.to !== to) {
      return <p className="text-sm text-muted py-6 text-center" role="status">Buscando…</p>;
    }
    if (result.count === 0) {
      return (
        <div className="text-center py-8 px-4 border border-dashed border-line rounded-2xl text-muted text-sm">
          <p className="font-bold text-ink mb-1">Nada encontrado para “{result.term}”</p>
          {period === '24' ? 'Tente outra palavra ou só parte dela.' : 'Tente outra palavra ou procure em mais meses.'}
          {period !== '24' && (
            <button type="button" onClick={() => choosePeriod('24')} className={cn(chipClass(false), "mx-auto mt-4")}>
              Buscar em 24 meses
            </button>
          )}
        </div>
      );
    }

    let lastMonth = '';
    const filters = (categoriesFound.length > 1 || cardsFound.length > 1) && (
      <div role="group" aria-label="Filtrar resultados" className={cn(chipRowClass, "mb-2")}>
        {categoriesFound.length > 1 && categoriesFound.map(id => (
          <button key={id} type="button" aria-pressed={activeCategory === id} onClick={() => setCategory(activeCategory === id ? undefined : id)} className={chipClass(activeCategory === id)}>
            <span className={cn("w-2.5 h-2.5 rounded-full", CATEGORIES[id].dotClass)} aria-hidden="true" />
            {CATEGORIES[id].label}
          </button>
        ))}
        {cardsFound.length > 1 && cardsFound.map(c => (
          <button key={c.id} type="button" aria-pressed={activeCard?.id === c.id} onClick={() => setCardId(activeCard?.id === c.id ? undefined : c.id)} className={chipClass(activeCard?.id === c.id)}>
            <CardThumb name={c.name} size="sm" />
            {c.name}
          </button>
        ))}
      </div>
    );
    if (view.count === 0) {
      return (
        <>
          {filters}
          <p className="py-8 px-4 text-center text-sm text-muted border border-dashed border-line rounded-2xl">Nada com esses dois filtros juntos. Toque em um deles para tirar.</p>
        </>
      );
    }
    return (
      <>
        {filters}
        <div className="rounded-2xl border border-accent/30 bg-accent/10 p-4">
          <p className="text-xs font-semibold text-accent">
            {[result.term, activeCategory && CATEGORIES[activeCategory].label, activeCard?.name, PERIODS.find(p => p.id === period)!.long].filter(Boolean).join(' · ')}
          </p>
          <p className="text-3xl font-bold font-display tabular-nums mt-0.5">{mask(view.total)}</p>
          <p className="text-xs text-soft mt-1 tabular-nums">
            {view.count} {view.count === 1 ? 'lançamento' : 'lançamentos'}
            {monthsWithSpending > 1 && ` · média de ${mask(view.total / monthsWithSpending)} nos ${monthsWithSpending} meses com gasto`}
          </p>
          {matchedTag && (
            <p className="inline-block mt-2 text-xs text-ink bg-accent/25 rounded-full px-2.5 py-0.5">Inclui tudo com a tag {matchedTag.name}</p>
          )}

          {monthsCount > 1 && (
            <div
              role="img"
              aria-label={`Total por mês: ${view.byMonth.map(m => `${monthLabel(m.monthKey, 'MMMM')} ${mask(m.total)}`).join(', ')}`}
              className={cn("grid items-end h-28 mt-4", monthsCount > 12 ? "gap-0.5" : "gap-1.5")}
              style={{ gridTemplateColumns: `repeat(${monthsCount}, minmax(0, 1fr))` }}
            >
              {view.byMonth.map((m, i) => (
                <div key={m.monthKey} title={`${monthLabel(m.monthKey, 'MMMM')}: ${mask(m.total)}`} className="flex flex-col items-center justify-end gap-1 h-full min-w-0">
                  {monthsCount <= 6 && m.total > 0 && !hideValues && (
                    <span aria-hidden="true" className="text-[11px] font-bold text-ink tabular-nums whitespace-nowrap">{Math.round(m.total)}</span>
                  )}
                  <span
                    aria-hidden="true"
                    className={cn("block w-3/4 max-w-[26px] rounded-t", m.total > 0 ? "bg-accent" : "bg-line")}
                    style={{ height: `${maxMonth > 0 ? Math.max(2, Math.round((m.total / maxMonth) * 72)) : 2}px` }}
                  />
                  <span aria-hidden="true" className="text-[11px] h-4 whitespace-nowrap text-muted capitalize">{(monthsCount <= 12 || i % 3 === 0) && monthLabel(m.monthKey).replace('.', '')}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {view.count > 1 && (
          <div className="flex justify-end mt-2 -mb-2">
            <button
              type="button"
              onClick={() => setSort(sort === 'recent' ? 'value' : 'recent')}
              aria-label={`Ordem: ${sort === 'recent' ? 'mais recentes' : 'maior valor'}. Trocar`}
              className="min-h-[44px] px-2 flex items-center gap-2 text-sm font-semibold text-accent hover:text-ink rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <ArrowDownWideNarrow className="w-4 h-4" aria-hidden="true" />
              {sort === 'recent' ? 'Mais recentes' : 'Maior valor'}
            </button>
          </div>
        )}
        <ul className="mt-2">
          {sortHits(view.hits, sort).map(hit => {
            const header = sort === 'recent' && hit.monthKey !== lastMonth;
            lastMonth = hit.monthKey;
            const category = CATEGORIES[hit.category];
            const details = [
              `${hit.date.slice(8)}/${hit.date.slice(5, 7)}${sort === 'value' ? `/${hit.date.slice(0, 4)}` : ''}`,
              category.label,
              hit.from && `de ${hit.from}`,
              ...hit.byCard.map(b => cardName(b.cardId)),
              tagName(hit.tagId),
            ].filter(Boolean).join(' · ');
            return (
              <Fragment key={`${hit.monthKey}-${hit.id}`}>
                {header && (
                  <li aria-hidden="true" className="flex justify-between text-xs font-bold uppercase tracking-wider text-muted pt-4 pb-1">
                    <span className="capitalize">{monthLabel(hit.monthKey, 'MMMM yyyy')}</span>
                    <span className="tabular-nums">{mask(totalOf(hit.monthKey))}</span>
                  </li>
                )}
                <li className="border-t border-line">
                  <button
                    type="button"
                    onClick={() => onOpenHit(hit)}
                    aria-label={`${hit.description}, ${details}, ${mask(hit.value)}. ${hit.from ? 'Mostrar no mês' : 'Abrir para ver ou editar'}`}
                    className="w-full flex items-center gap-3 min-h-[56px] py-2 text-left rounded-lg hover:bg-ink/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                  >
                    <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", category.dotClass)} aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate"><Highlight text={hit.description} term={trimmed} /></span>
                      <span className="block text-xs text-muted truncate">
                        {details}
                        {hit.items.length > 0 && <> · item: <Highlight text={hit.items.join(', ')} term={trimmed} /></>}
                      </span>
                    </span>
                    <span className="text-sm font-bold tabular-nums shrink-0">{mask(hit.value)}</span>
                  </button>
                </li>
              </Fragment>
            );
          })}
        </ul>
        <p className="text-xs text-muted mt-3">Nos compartilhados conta só a sua parte. Entradas e categorias escondidas ficam de fora.</p>
      </>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="search-title"
      title="Buscar gastos"
      description="Em todos os meses: quanto foi, quando e onde."
      descriptionId="search-description"
      icon={Search}
      size="lg"
    >
      <div className="p-6 space-y-4">
        <div className="flex items-center gap-2 bg-canvas border border-line rounded-xl pl-3 focus-within:border-accent transition-colors">
          <Search className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={term}
            onChange={e => setTerm(e.target.value)}
            maxLength={60}
            placeholder="Ex.: mercado, uber, 89,90"
            aria-label="O que você quer encontrar"
            autoComplete="off"
            className="flex-1 min-w-0 min-h-[48px] bg-transparent font-semibold placeholder:text-muted focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          {term && (
            <button
              type="button"
              onClick={() => { setTerm(''); inputRef.current?.focus(); }}
              aria-label="Limpar busca"
              className="w-11 h-11 flex items-center justify-center text-muted hover:text-ink rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div ref={periodsRef} role="group" aria-label="Período" className={chipRowClass}>
          {PERIODS.map(p => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() => choosePeriod(p.id)}
              className={chipClass(period === p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {onAsk && !trimmed && (
          <button
            type="button"
            onClick={onAsk}
            className="w-full min-h-[64px] flex items-center gap-3 px-4 py-3 rounded-2xl border border-accent/30 bg-accent/10 text-left hover:border-accent/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            <MessageCircleQuestion className="w-6 h-6 text-accent shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">Pergunte com suas palavras</span>
              <span className="block text-xs text-soft mt-0.5">“Qual mês gastei mais com mercado?”</span>
            </span>
            <ChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
          </button>
        )}

        <div aria-live="polite">{renderBody()}</div>
      </div>
    </ModalShell>
  );
}
