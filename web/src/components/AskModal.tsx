import { FormEvent, useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, MessageCircleQuestion } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import { api } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { CATEGORIES } from '../lib/categories';
import { monthKeyToDate } from '../lib/finance';
import { AskAnswer, AskQuery, AskUsage, STARTERS, buildAnswer, usageLevel } from '../lib/question';
import { cn, formatCurrency } from '../lib/utils';
import { CreditCard, Tag } from '../types';
import { ModalShell } from './ModalShell';

interface AskModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Troca a conversa pela busca da lupa */
  onSearch: () => void;
  cards: CreditCard[];
  tags: Tag[];
  hideValues: boolean;
  /** Administrador vê sempre o medidor; os demais, só perto do limite */
  showUsage: boolean;
}

interface Turn { id: number; question: string; answer?: AskAnswer; error?: string }

const MAX_LENGTH = 200;
const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";
const pillClass = cn("min-h-[44px] px-4 py-2 rounded-2xl border border-line text-left text-sm font-semibold text-ink hover:border-edge transition-colors disabled:opacity-50", focusRing);

/** Conversa sobre os gastos. Só lê: a pergunta vira filtros e as contas são do app. */
export function AskModal({ isOpen, onClose, onSearch, cards, tags, hideValues, showUsage }: AskModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastRef = useRef<HTMLDivElement>(null);
  const session = useRef(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [usage, setUsage] = useState<AskUsage | null>(null);
  const level = usage ? usageLevel(usage) : 'normal';
  const isOver = level === 'over';
  const left = usage ? usage.limit - usage.used : 0;

  // Best-effort: sem o medidor, a conversa funciona igual
  const refreshUsage = () => api.getAskStatus().then(s => setUsage(s.usage)).catch(() => {});
  useEffect(() => {
    if (isOpen) void refreshUsage();
  }, [isOpen]);

  const last = turns[turns.length - 1];
  const isBusy = !!last && !last.answer && !last.error;

  // Fechou, apagou: a conversa não fica guardada
  useEffect(() => {
    if (isOpen) return;
    session.current += 1;
    setTurns([]);
    setText('');
  }, [isOpen]);

  // A pergunta mais recente sobe para o topo, com a resposta logo abaixo
  useEffect(() => {
    lastRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [turns.length, isBusy]);

  const ask = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || isBusy || isOver) return;
    const current = session.current;
    const id = turns.length + 1;
    const previous = turns.reduce<AskQuery | undefined>((found, t) => (t.answer?.kind === 'answer' ? t.answer.query : found), undefined);
    setTurns(list => [...list, { id, question: trimmed }]);
    setText('');
    const update = (change: Partial<Turn>) => {
      if (session.current === current) setTurns(list => list.map(t => (t.id === id ? { ...t, ...change } : t)));
    };
    try {
      update({ answer: await api.ask(trimmed, previous) });
    } catch (e) {
      update({ error: e instanceof ApiError ? e.message : 'Não consegui responder agora. Tente de novo ou use a busca da lupa.' });
    }
    void refreshUsage();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="ask-title"
      title="Pergunte ao app"
      description="Sobre os seus gastos"
      descriptionId="ask-description"
      icon={MessageCircleQuestion}
      size="lg"
    >
      <div className="flex flex-col min-h-[calc(88vh-130px)] sm:min-h-[calc(85vh-120px)]">
        <div role="log" aria-live="polite" className="flex-1 px-4 sm:px-6 py-5 space-y-5">
          {turns.length === 0 && (
            <>
              <p className="max-w-[90%] rounded-2xl rounded-tl-md bg-raised px-4 py-3 text-[15px] leading-relaxed">
                Oi! Pergunte sobre os seus gastos do jeito que você falaria. Eu entendo a pergunta e faço as contas com os seus lançamentos.
              </p>
              <div>
                <p className="text-xs font-semibold text-muted mb-2">Experimente</p>
                <div className="flex flex-col items-start gap-2">
                  {STARTERS.map(s => <button key={s} type="button" onClick={() => ask(s)} disabled={isOver} className={pillClass}>{s}</button>)}
                </div>
              </div>
            </>
          )}
          {turns.map(turn => (
            <div key={turn.id} ref={turn === last ? lastRef : undefined} className={cn("space-y-3 scroll-mt-4", turn === last && "min-h-[45vh]")}>
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent-solid text-on-accent px-4 py-2.5 text-[15px] leading-snug break-words">{turn.question}</p>
              {!turn.answer && !turn.error && (
                <p className="w-fit rounded-2xl rounded-tl-md bg-raised px-4 py-3 text-sm text-muted motion-safe:animate-pulse">Entendendo a pergunta…</p>
              )}
              {turn.error && <p role="alert" className="max-w-[90%] rounded-2xl rounded-tl-md bg-raised px-4 py-3 text-sm text-bad">{turn.error}</p>}
              {turn.answer?.kind === 'unknown' && (
                <>
                  <p className="max-w-[90%] rounded-2xl rounded-tl-md bg-raised px-4 py-3 text-[15px] leading-relaxed">
                    Ainda não sei responder isso. Por enquanto eu digo quanto você gastou com alguma coisa num período, qual foi o mês mais alto e comparo os semestres.
                  </p>
                  {turn === last && !isOver && <FollowUps list={[STARTERS[0], STARTERS[2]]} onAsk={ask} />}
                </>
              )}
              {turn.answer?.kind === 'answer' && (
                <Answer answer={turn.answer} cards={cards} tags={tags} hideValues={hideValues} onAsk={turn === last && !isOver ? ask : undefined} />
              )}
            </div>
          ))}
        </div>

        <div className="sticky -bottom-1 bg-surface border-t border-line px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {isOver ? (
            <div role="status" className="rounded-2xl bg-raised px-4 py-3">
              <p className="text-sm font-bold">As perguntas de hoje acabaram</p>
              <p className="text-sm text-soft mt-0.5">Elas voltam de madrugada. Até lá, a busca da lupa continua funcionando.</p>
              <button type="button" onClick={onSearch} className={cn("w-full min-h-[44px] mt-3 rounded-2xl bg-accent-solid text-on-accent text-sm font-bold hover:bg-accent-solid-hover transition-colors", focusRing)}>Usar a busca</button>
            </div>
          ) : (
            <>
              <form onSubmit={submit} className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={text}
                  onChange={e => setText(e.target.value)}
                  maxLength={MAX_LENGTH}
                  placeholder="Pergunte sobre seus gastos"
                  aria-label="Sua pergunta"
                  autoComplete="off"
                  enterKeyHint="send"
                  className="flex-1 min-w-0 min-h-[48px] px-4 bg-canvas border border-edge rounded-2xl placeholder:text-muted focus:outline-none focus:border-accent transition-colors"
                />
                <button
                  type="submit"
                  disabled={isBusy || !text.trim()}
                  aria-label="Enviar pergunta"
                  className={cn("w-12 h-12 shrink-0 flex items-center justify-center rounded-2xl bg-accent-solid text-on-accent hover:bg-accent-solid-hover disabled:opacity-45 transition-colors", focusRing)}
                >
                  <ArrowUp className="w-5 h-5" aria-hidden="true" />
                </button>
              </form>
              {usage && (showUsage || level === 'near') && (
                <div className="mt-2.5 flex items-center gap-3 text-xs tabular-nums">
                  {showUsage && (
                    <span aria-hidden="true" className="flex-1 h-1.5 rounded-full bg-line overflow-hidden">
                      <span className={cn("block h-full rounded-full transition-all", level === 'near' ? "bg-warn" : "bg-accent")} style={{ width: `${Math.max(1.5, (usage.used / usage.limit) * 100)}%` }} />
                    </span>
                  )}
                  <span className={cn(!showUsage && "w-full text-center", level === 'near' ? "text-warn font-semibold" : "text-muted")}>
                    {showUsage ? `${usage.used} de ${usage.limit} perguntas hoje` : left === 1 ? 'Resta 1 pergunta hoje' : `Restam ${left} perguntas hoje`}
                  </span>
                </div>
              )}
              <p className="text-[11px] leading-snug text-muted mt-2 text-center">A pergunta, a data e os nomes das suas tags vão para a IA do Google, que pode usá-los para melhorar os produtos dela. Lançamentos e valores ficam no app.</p>
            </>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

function FollowUps({ list, onAsk }: { list: string[]; onAsk: (question: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {list.map(f => <button key={f} type="button" onClick={() => onAsk(f)} className={pillClass}>{f}</button>)}
    </div>
  );
}

interface AnswerProps {
  answer: Extract<AskAnswer, { kind: 'answer' }>;
  cards: CreditCard[];
  tags: Tag[];
  hideValues: boolean;
  /** Só a última resposta sugere continuações */
  onAsk?: (question: string) => void;
}

function Answer({ answer: { query, result }, cards, tags, hideValues, onAsk }: AnswerProps) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const [isListOpen, setIsListOpen] = useState(false);
  const money = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const view = buildAnswer(query, result, excluded, tags, cards, money);
  const label = (key: string, pattern: string) => format(monthKeyToDate(key), pattern, { locale: ptBR }).replace('.', '');
  const count = view.hits.length;
  const dense = view.byMonth.length > 12;

  const toggle = (name: string) => setExcluded(list => (list.includes(name) ? list.filter(n => n !== name) : [...list, name]));

  return (
    <>
      <div className="rounded-2xl rounded-tl-md bg-raised p-4">
        <p className="text-[15px] leading-relaxed">
          {view.sentence.before}
          {view.sentence.amount && <strong className="font-bold text-accent whitespace-nowrap tabular-nums">{view.sentence.amount}</strong>}
          {view.sentence.after}
        </p>
        {result.count === 0 && <p className="text-sm text-muted mt-1.5">Confira se a palavra é a mesma que você usa nos lançamentos, ou tente um período maior.</p>}

        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          <span className="text-xs text-muted">Entendi assim:</span>
          {view.chips.map(c => <span key={c} className="text-xs text-soft border border-line bg-surface rounded-full px-2.5 py-0.5">{c}</span>)}
        </div>

        {result.count > 0 && (
          <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold text-accent">{view.title}</p>
            {view.semesters ? (
              <div className="grid grid-cols-2 gap-3 mt-2">
                {([['1º semestre', view.semesters.first, 'bg-accent-solid'], ['2º semestre', view.semesters.second, 'bg-accent-tint']] as const).map(([name, value, color]) => (
                  <div key={name} className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs text-muted"><span aria-hidden="true" className={cn("w-2.5 h-2.5 rounded-sm shrink-0", color)} />{name}</p>
                    <p className="text-lg font-bold font-display tabular-nums mt-0.5">{money(value)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <p className="text-3xl font-bold font-display tabular-nums mt-0.5">{money(view.total)}</p>
                <p className="text-xs text-soft mt-1 tabular-nums">
                  {[
                    `${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`,
                    view.monthsWithSpending > 1 && `média de ${money(view.total / view.monthsWithSpending)} nos ${view.monthsWithSpending} meses com gasto`,
                    view.monthsWithSpending > 1 && view.top && `mês mais alto: ${label(view.top.monthKey, 'MMM')}`,
                  ].filter(Boolean).join(' · ')}
                </p>
              </>
            )}

            {!view.single && (
              <div
                role="img"
                aria-label={`Gasto por mês: ${view.byMonth.map(m => `${label(m.monthKey, 'MMMM')} ${money(m.total)}`).join(', ')}`}
                className={cn("grid items-end h-24 mt-4", dense ? "gap-0.5" : "gap-1")}
                style={{ gridTemplateColumns: `repeat(${view.byMonth.length}, minmax(0, 1fr))` }}
              >
                {view.byMonth.map((m, i) => (
                  <div key={m.monthKey} title={`${label(m.monthKey, 'MMMM')}: ${money(m.total)}`} className="flex flex-col items-center justify-end gap-1 h-full min-w-0">
                    <span
                      aria-hidden="true"
                      className={cn("block w-4/5 max-w-[26px] rounded-t transition-all duration-300", m.total === 0 ? "bg-line"
                        : view.semesters ? (Number(m.monthKey.slice(5)) > 6 ? "bg-accent-tint" : "bg-accent-solid")
                          : m === view.top ? "bg-accent" : "bg-accent/50")}
                      style={{ height: `${view.max > 0 ? Math.max(2, Math.round((m.total / view.max) * 68)) : 2}px` }}
                    />
                    <span aria-hidden="true" className="text-[11px] h-4 whitespace-nowrap text-muted">{(!dense || i % 3 === 0) && label(m.monthKey, 'MMM')}</span>
                  </div>
                ))}
              </div>
            )}

            {view.names.length > 1 && view.names.length <= 6 && (
              <div className="mt-4">
                <p className="text-xs text-muted mb-2">Encontrei com estes nomes. Toque para tirar da conta:</p>
                <div className="flex flex-wrap gap-2">
                  {view.names.map(({ name, count: times }) => {
                    const included = !excluded.includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={included}
                        onClick={() => toggle(name)}
                        className={cn("min-h-[44px] px-3.5 rounded-full border text-sm font-semibold transition-colors", focusRing,
                          included ? "border-accent bg-accent/15 text-ink" : "border-line text-muted line-through")}
                      >
                        {name} · {times}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              aria-expanded={isListOpen}
              onClick={() => setIsListOpen(!isListOpen)}
              disabled={count === 0}
              className={cn("w-full min-h-[44px] mt-3 -mb-2 flex items-center justify-between text-sm font-semibold text-accent rounded-lg disabled:text-muted", focusRing)}
            >
              {count === 0 ? 'Nenhum lançamento na conta' : isListOpen ? 'Esconder lançamentos' : count === 1 ? 'Ver o lançamento' : `Ver os ${count} lançamentos`}
              <ChevronDown className={cn("w-4 h-4 transition-transform", isListOpen && "rotate-180")} aria-hidden="true" />
            </button>
            {isListOpen && count > 0 && (
              <ul className="mt-2">
                {view.hits.map(h => (
                  <li key={`${h.monthKey}-${h.id}`} className="flex items-center gap-3 py-2.5 border-t border-line">
                    <span className="text-xs text-muted tabular-nums shrink-0">{h.date.slice(8)}/{h.date.slice(5, 7)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate">{h.description}</span>
                      <span className="block text-xs text-muted truncate">
                        {[CATEGORIES[h.category].label, h.from && `de ${h.from}`, ...h.byCard.map(b => cards.find(c => c.id === b.cardId)?.name), tags.find(t => t.id === h.tagId)?.name, h.items.length > 0 && h.items.join(', ')].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="text-sm font-bold tabular-nums shrink-0">{money(h.value)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {onAsk && <FollowUps list={view.followUps} onAsk={onAsk} />}
    </>
  );
}
