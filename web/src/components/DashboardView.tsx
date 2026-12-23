import type { ComponentType, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  CreditCard as CardIcon,
  Target,
  Activity,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Table2,
  LineChart as LineChartIcon,
  RotateCw,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, formatCurrency } from '../lib/utils';
import { monthKeyToDate } from '../lib/finance';
import { api } from '../lib/api';
import {
  Band,
  SAVED_MONTHS,
  UPCOMING_MONTHS,
  averageBase,
  closingOf,
  paceOf,
  savedByMonth,
  shiftMonth,
  tagDeviations,
  upcomingOf,
} from '../lib/dashboard';
import { estimateMonths } from '../lib/estimates';
import { CreditCard, MonthView, Tag } from '../types';
import { CardUsage } from './CardUsage';
import { ForecastPanel } from './ForecastPanel';
import { CardThumb } from './CardThumb';

interface DashboardViewProps {
  /** Mês exibido: as comparações e estimativas partem dele */
  month: MonthView;
  cards: CreditCard[];
  tags: Tag[];
  hideValues: boolean;
}

const panelClass = "card-elevated bg-surface border border-line rounded-3xl p-5 md:p-6";
const focusClass = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";
const smallButtonClass = cn("min-h-[44px] shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-bold text-soft hover:text-ink hover:bg-ink/10 transition-colors", focusClass);

/** Mesmas faixas e cores do cartão de saldo; nunca só a cor: sempre com ícone e texto */
const BAND_STYLE: Record<Band, { label: string; icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; text: string; bg: string; bar: string }> = {
  alta: { label: 'Sobra alta', icon: CheckCircle2, text: 'text-ok', bg: 'bg-ok/10', bar: 'bg-ok' },
  media: { label: 'Sobra média', icon: AlertCircle, text: 'text-warn', bg: 'bg-warn/10', bar: 'bg-warn' },
  baixa: { label: 'Sobra baixa', icon: AlertTriangle, text: 'text-bad', bg: 'bg-bad/10', bar: 'bg-bad' },
};

/** Cores do tema (index.css). A linha "normal" também é tracejada: não depende só da cor */
const PACE_COLORS = { current: 'rgb(var(--accent))', usual: 'rgb(var(--muted))' };

/** Listras do mês ainda em andamento (estimativa) */
const estimateStripes = {
  backgroundImage: 'repeating-linear-gradient(135deg, rgb(var(--surface) / 0.45) 0 4px, transparent 4px 8px)',
};

const monthName = (key: string, pattern: string) => format(monthKeyToDate(key), pattern, { locale: ptBR });

const tooltipProps = {
  contentStyle: { backgroundColor: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: '12px' },
  itemStyle: { color: 'rgb(var(--ink))' },
  labelStyle: { color: 'rgb(var(--muted))' },
};

/** Cabeçalho padrão dos painéis: selo com ícone, título legível e ação opcional */
function PanelHeader({ id, icon: Icon, title, subtitle, action }: {
  id?: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" aria-hidden={true} />
        </span>
        <div className="min-w-0">
          <h3 id={id} className="text-sm font-bold font-display text-ink">{title}</h3>
          {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

function BandChip({ band }: { band: Band }) {
  const style = BAND_STYLE[band];
  const Icon = style.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap", style.bg, style.text)}>
      <Icon className="w-3.5 h-3.5" aria-hidden={true} />
      {style.label}
    </span>
  );
}

interface Loaded {
  /** Do mais antigo para o mais recente, sem o mês exibido */
  previous: MonthView[];
  next: MonthView[];
}

/** Dashboard em página única: como o mês vai fechar, ritmo, diferença por tag, quanto guardou e o que vem por aí */
export default function DashboardView({ month, cards, tags, hideValues }: DashboardViewProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showTable, setShowTable] = useState(false);

  const money = (value: number) => (hideValues ? 'R$ ••••' : formatCurrency(value));

  // Meses anteriores (para médias e "quanto guardou") e próximos (estimativas); só leitura
  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    setError(false);
    const previousKeys = Array.from({ length: SAVED_MONTHS - 1 }, (_, i) => shiftMonth(month.monthKey, i - (SAVED_MONTHS - 1)));
    const nextKeys = Array.from({ length: UPCOMING_MONTHS }, (_, i) => shiftMonth(month.monthKey, i + 1));
    Promise.all([Promise.all(previousKeys.map(k => api.getMonth(k))), Promise.all(nextKeys.map(k => api.getMonth(k)))])
      .then(([previous, next]) => !cancelled && setLoaded({ previous, next }))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [month, attempt]);

  if (error) {
    return (
      <div className={cn(panelClass, "text-center py-10 space-y-3")} role="alert">
        <p className="text-sm text-soft">Não foi possível carregar os meses para comparar.</p>
        <button type="button" onClick={() => setAttempt(a => a + 1)} className={cn(smallButtonClass, "mx-auto bg-ink/5")}>
          <RotateCw className="w-4 h-4" aria-hidden="true" />
          Tentar de novo
        </button>
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className={cn(panelClass, "text-center py-10 text-sm text-muted")} role="status">
        Comparando com os outros meses…
      </div>
    );
  }

  const today = new Date();
  const base = averageBase(loaded.previous, today);
  const estimates = estimateMonths([...loaded.previous, month, ...loaded.next], today);
  const closing = closingOf(month, estimates, today);
  const pace = paceOf(month, base, today);
  const deviations = pace ? tagDeviations(month, base, tags, pace.untilDay) : [];
  const saved = savedByMonth([...loaded.previous, month], closing);
  const upcoming = upcomingOf(month, loaded.next, estimates);
  const shownName = monthName(month.monthKey, 'MMMM');

  const closedMonths = saved.filter(s => !s.estimate);
  const savedTotal = closedMonths.reduce((total, s) => total + s.value, 0);
  const savedMax = Math.max(1, ...saved.map(s => s.value));

  const closingTitle = closing.time === 'past'
    ? `Como ${shownName} fechou`
    : closing.time === 'current' ? `Como você vai fechar ${shownName}` : `Como ${shownName} deve fechar`;
  const closingStyle = BAND_STYLE[closing.band];

  const tableDays = pace
    ? pace.points.filter(p => p.day <= pace.untilDay && (p.day % 5 === 0 || p.day === 1 || p.day === pace.untilDay))
    : [];

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="cascade space-y-5">
      {/* 1. Como o mês vai fechar */}
      <section className={panelClass} aria-labelledby="dash-closing">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="dash-closing" className="text-sm font-bold font-display text-ink first-letter:uppercase">{closingTitle}</h3>
            <p className="text-xs text-muted mt-0.5">
              {closing.time === 'past' ? 'Disponível para guardar no fim do mês' : 'Disponível para guardar, estimado para o fim do mês'}
            </p>
          </div>
          <BandChip band={closing.band} />
        </div>
        <p className={cn("text-4xl font-semibold font-display tracking-tight tabular-nums mt-4 leading-none", closingStyle.text)}>
          {money(Math.max(0, closing.estimate))}
        </p>

        {closing.time === 'current' && (
          <dl className="mt-4 text-sm">
            <div className="flex justify-between gap-3 py-2 border-t border-line">
              <dt className="text-soft">Disponível hoje</dt>
              <dd className="font-bold tabular-nums">{money(closing.now)}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2 border-t border-line">
              <dt className="text-soft">
                Dia a dia até o fim do mês
                <span className="block text-xs text-muted">{closing.daysLeft === 1 ? 'Falta 1 dia' : `Faltam ${closing.daysLeft} dias`}</span>
              </dt>
              <dd className="font-bold tabular-nums">− {money(closing.remaining)}</dd>
            </div>
          </dl>
        )}

        <p className="text-xs text-muted mt-3">
          {closing.time === 'past' && 'É o que sobrou depois da reserva, com tudo o que foi lançado no mês.'}
          {closing.time === 'current' && (closing.basedOn > 0
            ? `O dia a dia é o que você costuma gastar depois do dia ${today.getDate()}, fora de recorrentes e parcelas, com base ${closing.basedOn === 1 ? 'no último mês' : `nos últimos ${closing.basedOn} meses`}. O que já está lançado não é descontado de novo.`
            : 'Ainda não há meses anteriores para comparar: a estimativa é o disponível de hoje.')}
          {closing.time === 'future' && `Entradas e o que fica do mês anterior, menos a reserva, os recorrentes e parcelas e ${money(closing.remaining)} de dia a dia.`}
        </p>
        {closing.estimate < 0 && (
          <p className="text-xs font-semibold text-bad mt-2">
            Nesse ritmo, faltariam {money(-closing.estimate)} para completar a reserva.
          </p>
        )}
      </section>

      {/* 2. Ritmo de gastos */}
      {pace && (
        <section className={panelClass} aria-labelledby="dash-pace">
          <PanelHeader
            id="dash-pace"
            icon={Activity}
            title="Seu ritmo de gastos"
            subtitle={pace.basedOn > 0 ? `Gasto acumulado no mês, comparado com a média dos últimos ${pace.basedOn === 1 ? 'mês' : `${pace.basedOn} meses`}` : 'Gasto acumulado no mês'}
            action={
              <button type="button" onClick={() => setShowTable(v => !v)} aria-pressed={showTable} className={smallButtonClass}>
                {showTable ? <LineChartIcon className="w-4 h-4" aria-hidden="true" /> : <Table2 className="w-4 h-4" aria-hidden="true" />}
                {showTable ? 'Ver gráfico' : 'Ver em tabela'}
              </button>
            }
          />

          <p className="text-sm text-ink">
            {closing.time === 'current' ? `Até hoje (dia ${pace.untilDay})` : 'No mês todo'} você gastou <strong className="tabular-nums">{money(pace.current)}</strong>
            {pace.basedOn > 0 && (
              Math.abs(pace.difference) < 1
                ? <>, o mesmo que o normal.</>
                : <>
                    {', '}
                    <strong className={cn("tabular-nums", pace.difference > 0 ? 'text-bad' : 'text-ok')}>
                      {money(Math.abs(pace.difference))} {pace.difference > 0 ? 'a mais' : 'a menos'}
                    </strong>
                    {' que o normal até esse dia.'}
                  </>
            )}
            {pace.basedOn === 0 && '.'}
          </p>

          {showTable ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Gasto acumulado por dia</caption>
                <thead>
                  <tr className="text-xs text-muted text-left">
                    <th scope="col" className="py-2 font-semibold">Dia</th>
                    <th scope="col" className="py-2 font-semibold text-right">Este mês</th>
                    {pace.basedOn > 0 && <th scope="col" className="py-2 font-semibold text-right">Normal</th>}
                  </tr>
                </thead>
                <tbody>
                  {tableDays.map(p => (
                    <tr key={p.day} className="border-t border-line">
                      <th scope="row" className="py-2 font-semibold text-soft text-left">{p.day}</th>
                      <td className="py-2 text-right tabular-nums">{money(p.current ?? 0)}</td>
                      {pace.basedOn > 0 && <td className="py-2 text-right tabular-nums text-soft">{money(p.usual ?? 0)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="h-56 mt-4" role="img" aria-label={`Gasto acumulado até o dia ${pace.untilDay}: ${money(pace.current)}${pace.basedOn > 0 ? `; normal até esse dia: ${money(pace.usual)}` : ''}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={pace.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis
                    tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    width={hideValues ? 8 : 68}
                    tickFormatter={(v: number) => (hideValues ? '' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact' }).format(v))}
                  />
                  <RechartsTooltip
                    {...tooltipProps}
                    labelFormatter={(day: number) => `Dia ${day}`}
                    formatter={(value: number) => money(value)}
                  />
                  <Legend formatter={(value: string) => <span className="text-xs text-soft">{value}</span>} />
                  {pace.basedOn > 0 && (
                    <Line type="monotone" dataKey="usual" name="Normal" stroke={PACE_COLORS.usual} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                  )}
                  <Line type="monotone" dataKey="current" name="Este mês" stroke={PACE_COLORS.current} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {/* 3. De onde veio a diferença */}
      {pace && deviations.length > 0 && (
        <section className={panelClass} aria-labelledby="dash-diff">
          <PanelHeader
            id="dash-diff" icon={Target} title="De onde veio a diferença" subtitle="Tags que mais mudaram em relação ao normal, até o mesmo dia" />
          <ul className="space-y-2">
            {deviations.map(d => {
              const up = d.difference > 0;
              const Icon = up ? TrendingUp : TrendingDown;
              return (
                <li key={d.tagId ?? 'sem-tag'} className="bg-canvas border border-line rounded-2xl p-3.5 flex items-center gap-3">
                  <span className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", up ? 'bg-bad/10 text-bad' : 'bg-ok/10 text-ok')}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-bold truncate">{d.name}</p>
                      <span className={cn("text-sm font-bold tabular-nums whitespace-nowrap", up ? 'text-bad' : 'text-ok')}>
                        {money(Math.abs(d.difference))} {up ? 'a mais' : 'a menos'}
                      </span>
                    </div>
                    <p className="text-xs text-muted mt-0.5">{money(d.current)} este mês · {money(d.usual)} normalmente</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* 4. Quanto guardou por mês */}
      {saved.length > 0 && (
        <section className={panelClass} aria-labelledby="dash-saved">
          <PanelHeader
            id="dash-saved" icon={PiggyBank} title="Quanto você guardou por mês" subtitle="Disponível para guardar no fim de cada mês" />
          <ul className="space-y-2.5">
            {saved.map(s => {
              const style = BAND_STYLE[s.band];
              const Icon = style.icon;
              return (
                <li key={s.monthKey} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3">
                  <span className="text-xs font-semibold text-soft capitalize">{monthName(s.monthKey, 'MMM')}</span>
                  <span className="h-3 rounded-full bg-ink/5 overflow-hidden" aria-hidden="true">
                    <span
                      className={cn("block h-full rounded-full", style.bar, s.estimate && "opacity-80")}
                      style={{ width: `${Math.max(2, (s.value / savedMax) * 100)}%`, ...(s.estimate ? estimateStripes : {}) }}
                    />
                  </span>
                  <span className={cn("flex items-center gap-1.5 text-sm font-bold tabular-nums whitespace-nowrap", style.text)}>
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="sr-only">{style.label}:</span>
                    {money(s.value)}
                    {s.estimate && <span className="text-xs font-semibold text-muted">estimado</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {closedMonths.length > 0 && (
            <p className="text-xs text-muted mt-4">
              {closedMonths.length === 1
                ? `No mês fechado, você guardou ${money(savedTotal)}.`
                : `Nos ${closedMonths.length} meses fechados, você guardou ${money(savedTotal)} — em média ${money(savedTotal / closedMonths.length)} por mês.`}
            </p>
          )}
        </section>
      )}

      {/* 5. O que vem por aí */}
      <section className={panelClass} aria-labelledby="dash-next">
        <PanelHeader
            id="dash-next" icon={CalendarClock} title="O que vem por aí" subtitle="Disponível estimado nos próximos meses" />
        <ul className="space-y-2">
          {upcoming.months.map(m => (
            <li key={m.monthKey} className="bg-canvas border border-line rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold capitalize">{monthName(m.monthKey, 'MMMM')}</p>
                <p className="text-xs text-muted">{money(m.committed)} já comprometidos</p>
              </div>
              <div className="text-right">
                <p className={cn("text-sm font-bold tabular-nums", BAND_STYLE[m.band].text)}>{money(Math.max(0, m.available))}</p>
                <BandChip band={m.band} />
              </div>
            </li>
          ))}
        </ul>
        {upcoming.freed && (
          <p className="text-xs text-soft mt-3">
            {upcoming.freed.count === 1 ? 'Uma parcela termina' : `${upcoming.freed.count} parcelas terminam`} em{' '}
            {monthName(upcoming.freed.monthKey, 'MMMM')}: a partir de{' '}
            {monthName(shiftMonth(upcoming.freed.monthKey, 1), 'MMMM')} sobram{' '}
            <strong className="text-ok tabular-nums">{money(upcoming.freed.value)}</strong> a mais por mês.
          </p>
        )}
        <p className="text-xs text-muted mt-2">
          Estimativa com o salário de {money(upcoming.salary)}, o que fica do mês anterior, a reserva, os compromissos de cada mês e {money(upcoming.everyday)} de dia a dia.
        </p>
        <details className="mt-4 group">
          <summary className={cn("min-h-[44px] flex items-center cursor-pointer text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-xl px-1", focusClass)}>
            Ver detalhes dos próximos meses
          </summary>
          <div className="mt-3">
            <ForecastPanel month={month} />
          </div>
        </details>
      </section>

      {/* 6. Uso dos cartões */}
      {cards.length > 0 && (
        <section className={panelClass} aria-labelledby="dash-cards">
          <PanelHeader
            id="dash-cards" icon={CardIcon} title="Uso dos cartões no mês" subtitle="Quanto cada cartão já consumiu" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {cards.map(card => (
              <div key={card.id} className="bg-canvas border border-line rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <CardThumb name={card.name} />
                  <span className="font-bold text-sm">{card.name}</span>
                </div>
                <CardUsage card={card} used={month.cardUsage[card.id] ?? 0} />
              </div>
            ))}
          </div>
        </section>
      )}
    </motion.div>
  );
}
