import { Fragment, useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { format, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import { api } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { CATEGORIES } from '../lib/categories';
import { monthKeyToDate } from '../lib/finance';
import { cn, formatCurrency } from '../lib/utils';
import { CreditCard, SearchHit, SearchResult, Tag } from '../types';
import { ModalShell } from './ModalShell';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: CreditCard[];
  tags: Tag[];
  hideValues: boolean;
  /** Leva ao mês do lançamento e abre a edição dele */
  onOpenHit: (hit: SearchHit) => void;
}

type PeriodId = 'month' | '3' | '6' | 'year';
const PERIODS: { id: PeriodId; label: string }[] = [
  { id: 'month', label: 'Este mês' },
  { id: '3', label: 'Últimos 3 meses' },
  { id: '6', label: 'Últimos 6 meses' },
  { id: 'year', label: 'Este ano' },
];
/** Lembra o período enquanto o app está aberto */
let lastPeriod: PeriodId = 'year';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

function periodRange(id: PeriodId) {
  const today = new Date();
  const to = format(today, 'yyyy-MM');
  const from = id === 'month' ? to
    : id === 'year' ? `${today.getFullYear()}-01`
    : format(subMonths(today, Number(id) - 1), 'yyyy-MM');
  return { from, to };
}

/** Destaca o trecho buscado (comparando sem acento; o texto mostrado continua o original) */
function Highlight({ text, term }: { text: string; term: string }) {
  const wanted = norm(term.trim());
  const index = wanted ? norm(text).indexOf(wanted) : -1;
  // Só destaca quando a normalização não mudou o tamanho do texto (posições batem)
  if (index < 0 || norm(text).length !== text.length) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="bg-accent/35 text-white rounded px-0.5">{text.slice(index, index + wanted.length)}</mark>
      {text.slice(index + wanted.length)}
    </>
  );
}

/** Busca de gastos em vários meses (lupa do cabeçalho). Só lê. */
export function SearchModal({ isOpen, onClose, cards, tags, hideValues, onOpenHit }: SearchModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const inputRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState('');
  const [period, setPeriod] = useState<PeriodId>(lastPeriod);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = term.trim();
  const { from, to } = periodRange(period);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || trimmed.length < MIN_CHARS) {
      setResult(null);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      api.searchExpenses(trimmed, from, to)
        .then(r => { if (!cancelled) setResult(r); })
        .catch(e => { if (!cancelled) setError(e instanceof ApiError ? e.message : 'Não foi possível buscar agora. Tente de novo.'); })
        .finally(() => { if (!cancelled) setLoading(false); });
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

  const monthsCount = result?.byMonth.length ?? 0;
  const maxMonth = Math.max(0, ...(result?.byMonth.map(m => m.total) ?? [0]));
  const monthLabel = (key: string, pattern = 'MMM') => format(monthKeyToDate(key), pattern, { locale: ptBR });
  const totalOf = (key: string) => result?.byMonth.find(m => m.monthKey === key)?.total ?? 0;

  const renderBody = () => {
    if (trimmed.length < MIN_CHARS) {
      return (
        <div className="text-sm text-gray-400">
          <p>Busque pela descrição, por um item de compra agrupada ou pelo nome de uma tag.</p>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {suggestions.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTerm(s)}
                  className="min-h-[44px] px-4 rounded-full border border-line text-gray-200 text-sm font-semibold hover:border-zinc-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
    if (error) return <p className="text-sm text-rose-300 py-6 text-center" role="alert">{error}</p>;
    if (!result || (loading && result.term !== trimmed)) {
      return <p className="text-sm text-gray-400 py-6 text-center" role="status">Buscando…</p>;
    }
    if (result.count === 0) {
      return (
        <div className="text-center py-8 px-4 border border-dashed border-line rounded-2xl text-gray-400 text-sm">
          <p className="font-bold text-gray-100 mb-1">Nada encontrado para “{result.term}”</p>
          Tente outra palavra ou um período maior.
        </div>
      );
    }

    let lastMonth = '';
    return (
      <>
        <div className="rounded-2xl border border-accent/30 bg-accent/10 p-4">
          <p className="text-xs font-semibold text-accent-soft">
            {result.term} · {PERIODS.find(p => p.id === period)!.label.toLowerCase()}
          </p>
          <p className="text-3xl font-bold font-display tabular-nums mt-0.5">{mask(result.total)}</p>
          <p className="text-xs text-gray-300 mt-1 tabular-nums">
            {result.count} {result.count === 1 ? 'lançamento' : 'lançamentos'}
            {monthsCount > 1 && ` · média de ${mask(result.total / monthsCount)} por mês`}
          </p>
          {matchedTag && (
            <p className="inline-block mt-2 text-xs text-indigo-100 bg-accent/25 rounded-full px-2.5 py-0.5">Inclui tudo com a tag {matchedTag.name}</p>
          )}

          {monthsCount > 1 && (
            <div
              role="img"
              aria-label={`Total por mês: ${result.byMonth.map(m => `${monthLabel(m.monthKey, 'MMMM')} ${mask(m.total)}`).join(', ')}`}
              className="grid gap-1.5 items-end h-28 mt-4"
              style={{ gridTemplateColumns: `repeat(${monthsCount}, minmax(0, 1fr))` }}
            >
              {result.byMonth.map(m => (
                <div key={m.monthKey} title={`${monthLabel(m.monthKey, 'MMMM')}: ${mask(m.total)}`} className="flex flex-col items-center justify-end gap-1 h-full min-w-0">
                  {monthsCount <= 6 && m.total > 0 && !hideValues && (
                    <span aria-hidden="true" className="text-[10px] font-bold text-gray-200 tabular-nums whitespace-nowrap">{Math.round(m.total)}</span>
                  )}
                  <span
                    aria-hidden="true"
                    className={cn("block w-3/4 max-w-[26px] rounded-t", m.total > 0 ? "bg-accent" : "bg-line")}
                    style={{ height: `${maxMonth > 0 ? Math.max(2, Math.round((m.total / maxMonth) * 72)) : 2}px` }}
                  />
                  <span aria-hidden="true" className="text-[10px] text-gray-400 capitalize">{monthLabel(m.monthKey).replace('.', '')}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <ul className="mt-2">
          {result.hits.map(hit => {
            const header = hit.monthKey !== lastMonth;
            lastMonth = hit.monthKey;
            const category = CATEGORIES[hit.category];
            const details = [
              `${hit.date.slice(8)}/${hit.date.slice(5, 7)}`,
              category.label,
              cardName(hit.cardId),
              tagName(hit.tagId),
            ].filter(Boolean).join(' · ');
            return (
              <Fragment key={`${hit.monthKey}-${hit.id}`}>
                {header && (
                  <li aria-hidden="true" className="flex justify-between text-xs font-bold uppercase tracking-wider text-gray-400 pt-4 pb-1">
                    <span className="capitalize">{monthLabel(hit.monthKey, 'MMMM yyyy')}</span>
                    <span className="tabular-nums">{mask(totalOf(hit.monthKey))}</span>
                  </li>
                )}
                <li className="border-t border-line">
                  <button
                    type="button"
                    onClick={() => onOpenHit(hit)}
                    aria-label={`${hit.description}, ${details}, ${mask(hit.value)}. Abrir para ver ou editar`}
                    className="w-full flex items-center gap-3 min-h-[56px] py-2 text-left rounded-lg hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                  >
                    <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", category.dotClass)} aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate"><Highlight text={hit.description} term={trimmed} /></span>
                      <span className="block text-xs text-gray-400 truncate">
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
        <p className="text-xs text-gray-400 mt-3">Nos compartilhados conta só a sua parte. Entradas e categorias escondidas ficam de fora.</p>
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
          <Search className="w-4 h-4 text-gray-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={term}
            onChange={e => setTerm(e.target.value)}
            maxLength={60}
            placeholder="Ex.: médico, mercado, uber"
            aria-label="O que você quer encontrar"
            autoComplete="off"
            className="flex-1 min-w-0 min-h-[48px] bg-transparent font-semibold placeholder:text-gray-400 focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          {term && (
            <button
              type="button"
              onClick={() => { setTerm(''); inputRef.current?.focus(); }}
              aria-label="Limpar busca"
              className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div role="group" aria-label="Período" className="flex gap-1.5 overflow-x-auto scrollbar-hide -mx-1 px-1 pb-1">
          {PERIODS.map(p => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() => choosePeriod(p.id)}
              className={cn(
                "shrink-0 min-h-[44px] px-3.5 rounded-full border text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70",
                period === p.id ? "bg-accent-solid border-accent-solid text-white" : "border-line bg-raised text-gray-200 hover:border-zinc-600",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div aria-live="polite">{renderBody()}</div>
      </div>
    </ModalShell>
  );
}
