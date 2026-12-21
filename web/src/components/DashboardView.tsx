import type { ComponentType, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  PieChart as PieIcon,
  CreditCard as CardIcon,
  Target,
  CalendarClock,
  Tag as TagIcon,
  Trophy,
  ChevronLeft,
  ChevronRight,
  ArrowDownToLine,
  ArrowUpRight,
  Wallet,
  BarChart3,
  History,
  Layers,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Cell,
  PieChart as RePieChart,
  Pie,
  ComposedChart,
  Line,
  LineChart,
  Legend,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, formatCurrency } from '../lib/utils';
import { HistoryPoint, Totals, monthKeyToDate } from '../lib/finance';
import { api } from '../lib/api';
import { CategoriaGasto, CreditCard, Insights, MonthView } from '../types';
import { CardUsage } from './CardUsage';
import { ForecastPanel } from './ForecastPanel';
import { CardThumb } from './CardThumb';

type DashboardTab = 'month' | 'next' | 'history';
const TABS: { id: DashboardTab; label: string }[] = [
  { id: 'month', label: 'Este mês' },
  { id: 'next', label: 'Próximos' },
  { id: 'history', label: 'Histórico' },
];
/** Lembra a sub-aba enquanto o app está aberto (trocar de mês remonta a tela) */
let lastTab: DashboardTab = 'month';

const segmentClass = "min-h-[44px] rounded-xl font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";
const segmentOn = "bg-accent-solid text-white";
const segmentOff = "text-gray-400 hover:text-white";

interface DashboardViewProps {
  /** Mês exibido: a previsão conta a partir dele */
  month: MonthView;
  totals: Totals;
  history: HistoryPoint[];
  insights: Insights | null;
  cards: CreditCard[];
  cardUsage: Record<string, number>;
}

// Validated for color-vision deficiency against the #141414 surface
const HISTORY_COLORS = {
  income: '#0d9488',
  expenses: '#f43f5e',
  balance: '#e5e7eb',
};

/** Mesma identidade de cor das categorias no resto do app (Section/categories.ts) */
const CATEGORY_META: Record<CategoriaGasto, { label: string; color: string }> = {
  fixed: { label: 'Fixos', color: '#facc15' },
  credit: { label: 'Cartão', color: '#a855f7' },
  pix: { label: 'PIX', color: '#06b6d4' },
  extra: { label: 'Extras', color: '#f97316' },
  shared: { label: 'Compartilhados', color: '#ec4899' },
};
const CATEGORY_ORDER: CategoriaGasto[] = ['fixed', 'credit', 'pix', 'extra', 'shared'];

const compactCurrency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
});

const tooltipProps = {
  contentStyle: { backgroundColor: '#141414', border: '1px solid #262626', borderRadius: '12px' },
  itemStyle: { color: '#fff' },
  labelStyle: { color: '#9ca3af' },
  formatter: (value: number) => formatCurrency(value),
};

const axisTick = { fill: '#9ca3af', fontSize: 12 };

const legendFormatter = (value: string) => <span className="text-xs text-gray-300">{value}</span>;

const monthLabel = (monthKey: string) => format(monthKeyToDate(monthKey), 'MMM/yy', { locale: ptBR });

const panelClass = "card-elevated bg-surface border border-line rounded-3xl p-5 md:p-6";
/** Botão de ação pequeno no cabeçalho do painel: alvo de toque de 44px */
const iconButtonClass = "w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/** Alta = vermelho (gastou mais), baixa = verde (gastou menos); nunca só pela cor, sempre com ícone + texto */
const trendStyle = (direcao: 'alta' | 'baixa' | 'estavel') =>
  direcao === 'alta'
    ? { icon: TrendingUp, text: 'text-rose-300', bg: 'bg-rose-500/10' }
    : direcao === 'baixa'
    ? { icon: TrendingDown, text: 'text-emerald-300', bg: 'bg-emerald-500/10' }
    : { icon: Minus, text: 'text-gray-300', bg: 'bg-white/5' };

/** Cabeçalho padrão dos painéis: selo com ícone, título legível e ação opcional */
function PanelHeader({ icon: Icon, title, subtitle, action }: {
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-5">
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <span className="w-9 h-9 rounded-xl bg-accent/15 text-accent-soft flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" aria-hidden={true} />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-sm font-bold font-display text-gray-100">{title}</h3>
          {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Cartão de insight: um número em destaque, com apoio textual (nunca só a cor) */
function InsightTile({ icon: Icon, title, value, valueClass, support, badge }: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  value: string;
  valueClass?: string;
  support: string;
  badge?: { text: string; className: string };
}) {
  return (
    <div className="bg-canvas border border-line rounded-2xl p-4 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="flex items-center gap-2 text-xs font-semibold text-gray-300">
          <Icon className="w-3.5 h-3.5 text-accent-soft" aria-hidden="true" />
          {title}
        </span>
        {badge && (
          <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full", badge.className)}>{badge.text}</span>
        )}
      </div>
      <p className={cn("text-2xl font-bold font-display tabular-nums tracking-tight", valueClass)}>{value}</p>
      <p className="text-xs text-gray-400 mt-1.5">{support}</p>
    </div>
  );
}

/** Mini-cartão de totais do ano (rótulo + valor) */
function YearStat({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="bg-canvas border border-line rounded-2xl p-3.5 md:p-4 min-w-0">
      <p className="text-xs font-semibold text-gray-400">{label}</p>
      <p className={cn("text-base md:text-lg font-bold font-display tabular-nums mt-1 truncate", valueClass)}>{value}</p>
    </div>
  );
}

/** Totais do ano escolhido (soma de jan–dez), buscando o histórico desse ano sob demanda */
function YearlyOverview() {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [points, setPoints] = useState<HistoryPoint[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPoints(null);
    setError(false);
    api.getHistory(`${year}-12`, 12)
      .then(p => !cancelled && setPoints(p))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [year]);

  const monthsWithData = (points ?? []).filter(p => p.monthKey.startsWith(`${year}-`));
  const totalIncome = monthsWithData.reduce((sum, p) => sum + p.income, 0);
  const totalExpenses = monthsWithData.reduce((sum, p) => sum + p.expenses, 0);
  const yearBalance = totalIncome - totalExpenses;
  const chartData = monthsWithData.map(p => ({ ...p, label: format(monthKeyToDate(p.monthKey), 'MMM', { locale: ptBR }) }));

  return (
    <div className={panelClass}>
      <PanelHeader
        icon={History}
        title="Visão anual"
        subtitle="Soma de janeiro a dezembro"
        action={
          <div className="flex items-center gap-1 bg-canvas border border-line rounded-xl p-1 shrink-0">
            <button
              type="button"
              onClick={() => setYear(y => y - 1)}
              aria-label="Ano anterior"
              className={iconButtonClass}
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="text-sm font-bold font-display tabular-nums w-12 text-center" aria-live="polite">{year}</span>
            <button
              type="button"
              onClick={() => setYear(y => y + 1)}
              disabled={year >= currentYear}
              aria-label="Próximo ano"
              className={iconButtonClass}
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        }
      />

      {error ? (
        <p className="text-sm text-rose-400 py-10 text-center">Não foi possível carregar o histórico de {year}.</p>
      ) : points === null ? (
        <p className="text-sm text-gray-400 py-10 text-center" role="status">Carregando…</p>
      ) : monthsWithData.every(p => p.income === 0 && p.expenses === 0) ? (
        <p className="text-sm text-gray-400 py-10 text-center">Sem movimentação registrada em {year}.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 md:gap-3 mb-6">
            <YearStat label="Entradas" value={formatCurrency(totalIncome)} valueClass="text-emerald-400" />
            <YearStat label="Gastos" value={formatCurrency(totalExpenses)} />
            <YearStat label="Saldo do ano" value={formatCurrency(yearBalance)} valueClass={yearBalance < 0 ? "text-rose-400" : undefined} />
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={2} barCategoryGap="25%">
                <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={72}
                  tick={axisTick}
                  tickFormatter={(val: number) => compactCurrency.format(val)}
                />
                <RechartsTooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} {...tooltipProps} />
                <Legend iconType="circle" iconSize={10} formatter={legendFormatter} />
                <Bar dataKey="income" name="Entradas" fill={HISTORY_COLORS.income} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expenses" name="Gastos" fill={HISTORY_COLORS.expenses} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}

export default function DashboardView({ month, totals, history, insights, cards, cardUsage }: DashboardViewProps) {
  const [tab, setTab] = useState<DashboardTab>(lastTab);
  const [categoryChart, setCategoryChart] = useState<'bars' | 'pie'>('bars');
  const selectTab = (next: DashboardTab) => {
    lastTab = next;
    setTab(next);
  };

  const categoryData = CATEGORY_ORDER
    .map(cat => ({
      name: CATEGORY_META[cat].label,
      // Só a sua parte nos compartilhados: é o que entra no seu saldo
      value: cat === 'shared' ? totals.sharedMine : totals[cat],
      color: CATEGORY_META[cat].color,
    }))
    .filter(d => d.value > 0);

  const totalExpenses = totals.expenses;
  const topCategory = [...categoryData].sort((a, b) => b.value - a.value)[0];
  const historyData = history.map(p => ({ ...p, label: monthLabel(p.monthKey) }));
  const evolucaoData = (insights?.evolucaoPorCategoria ?? []).map(m => ({ ...m, label: monthLabel(m.monthKey) }));
  const destaque = insights?.categoriasVariacao[0];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      <div className="flex gap-1 bg-surface border border-line rounded-2xl p-1" role="group" aria-label="Seções do Dashboard">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => selectTab(t.id)}
            className={cn(segmentClass, 'flex-1 text-sm', tab === t.id ? segmentOn : segmentOff)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'month' && (
        <>
          {/* Resumo do mês: os três números que mais importam, em destaque */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card-elevated bg-surface border border-line rounded-2xl p-4 flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
                <ArrowDownToLine className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400">Entradas no mês</p>
                <p className="text-lg font-bold font-display tabular-nums text-emerald-400 truncate">{formatCurrency(totals.income)}</p>
              </div>
            </div>
            <div className="card-elevated bg-surface border border-line rounded-2xl p-4 flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-300 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400">Gastos no mês</p>
                <p className="text-lg font-bold font-display tabular-nums truncate">{formatCurrency(totals.expenses)}</p>
              </div>
            </div>
            <div className="card-elevated bg-surface border border-line rounded-2xl p-4 flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-accent/15 text-accent-soft flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-400">Saldo do mês</p>
                <p className={cn("text-lg font-bold font-display tabular-nums truncate", totals.balance < 0 && "text-rose-400")}>
                  {formatCurrency(totals.balance)}
                </p>
              </div>
            </div>
          </div>

          {/* Insights */}
          {insights && (insights.tendencia || destaque || insights.projecao) && (
            <div className={panelClass}>
              <PanelHeader
                icon={Target}
                title="Insights do mês"
                subtitle={insights.mesesComparados > 0 ? `Comparado com a média dos últimos ${insights.mesesComparados} meses` : undefined}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {insights.tendencia && (() => {
                  const t = insights.tendencia;
                  const style = trendStyle(t.direcao);
                  return (
                    <InsightTile
                      icon={style.icon}
                      title="Tendência de gastos"
                      value={formatCurrency(t.gastosAtual)}
                      support={`${formatCurrency(t.mediaAnterior)} em média antes`}
                      badge={t.percentualVariacao === null ? undefined : {
                        text: `${t.direcao === 'estavel' ? '≈' : t.direcao === 'alta' ? '+' : ''}${t.percentualVariacao.toFixed(1)}%`,
                        className: cn(style.bg, style.text),
                      }}
                    />
                  );
                })()}
                {destaque && (
                  <InsightTile
                    icon={Target}
                    title="Categoria que mais mudou"
                    value={CATEGORY_META[destaque.categoria].label}
                    support={destaque.percentualVariacao === null
                      ? `Nova este mês: ${formatCurrency(destaque.valorAtual)}`
                      : `${destaque.percentualVariacao > 0 ? 'Subiu' : 'Caiu'} ${Math.abs(destaque.percentualVariacao).toFixed(1)}% (${formatCurrency(destaque.valorAtual)} vs ${formatCurrency(destaque.mediaAnterior)})`}
                  />
                )}
                {insights.projecao && (
                  <InsightTile
                    icon={CalendarClock}
                    title="Projeção de fechamento"
                    value={formatCurrency(insights.projecao.saldoProjetado)}
                    valueClass={insights.projecao.saldoProjetado < 0 ? 'text-rose-400' : undefined}
                    support={`No ritmo atual (${insights.projecao.diasPassados} de ${insights.projecao.diasNoMes} dias)`}
                  />
                )}
              </div>
            </div>
          )}

          {categoryData.length === 0 ? (
            <div className={`${panelClass} flex flex-col items-center text-center py-10`}>
              <div className="w-14 h-14 bg-raised rounded-2xl flex items-center justify-center mb-4">
                <PieIcon className="w-6 h-6 text-gray-300" aria-hidden="true" />
              </div>
              <h3 className="font-bold font-display">Sem gastos neste mês</h3>
              <p className="text-sm text-gray-400 mt-1 max-w-sm">
                Adicione registros na tela Início para ver aqui a distribuição dos seus gastos.
              </p>
            </div>
          ) : (
            <div className={panelClass}>
              <PanelHeader
                icon={categoryChart === 'bars' ? BarChart3 : PieIcon}
                title="Gastos por categoria"
                subtitle="Quanto cada categoria pesa no mês"
                action={
                  <div className="flex gap-1 bg-canvas border border-line rounded-xl p-1 shrink-0" role="group" aria-label="Formato do gráfico">
                    {(['bars', 'pie'] as const).map(kind => (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={categoryChart === kind}
                        onClick={() => setCategoryChart(kind)}
                        className={cn(segmentClass, 'px-3 text-xs', categoryChart === kind ? segmentOn : segmentOff)}
                      >
                        {kind === 'bars' ? 'Barras' : 'Pizza'}
                      </button>
                    ))}
                  </div>
                }
              />
              {categoryChart === 'bars' ? (
                <>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={axisTick} />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          width={72}
                          tick={axisTick}
                          tickFormatter={(val: number) => compactCurrency.format(val)}
                        />
                        <RechartsTooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} {...tooltipProps} />
                        <Bar dataKey="value" name="Total" radius={[6, 6, 0, 0]}>
                          {categoryData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </>
              ) : (
                <>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <RePieChart>
                        <Pie
                          data={categoryData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={100}
                          paddingAngle={5}
                          dataKey="value"
                          stroke="none"
                        >
                          {categoryData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip {...tooltipProps} />
                      </RePieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="grid grid-cols-2 gap-2.5 mt-5">
                    {categoryData.map((item) => (
                      <li key={item.name} className="flex items-center gap-3 bg-canvas p-3 rounded-2xl border border-line min-w-0">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-xs text-gray-400 font-semibold truncate">{item.name}</p>
                          <p className="text-sm font-bold tabular-nums">{totalExpenses > 0 ? ((item.value / totalExpenses) * 100).toFixed(1) : 0}%</p>
                          <p className="text-xs text-gray-400 truncate tabular-nums">{formatCurrency(item.value)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="mt-5 bg-canvas border border-emerald-500/25 rounded-2xl p-4">
                <div className="flex items-start gap-3">
                  <TrendingUp className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-emerald-300 font-bold">Sugestão de economia</p>
                    <p className="text-sm text-gray-300 mt-1">
                      Seus gastos em "{topCategory.name}" são os mais altos ({formatCurrency(topCategory.value)}).
                      Considere analisar itens desnecessários nesta categoria.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Maiores gastos e gasto por tag */}
          {insights && (insights.maioresGastos.length > 0 || insights.gastosPorTag.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {insights.maioresGastos.length > 0 && (
                <div className={panelClass}>
                  <PanelHeader icon={Trophy} title="Maiores gastos do mês" subtitle="Os cinco lançamentos de maior valor" />
                  <ol className="space-y-1">
                    {insights.maioresGastos.map((g, index) => (
                      <li key={index} className="flex items-center gap-3 py-2.5 border-t border-line first:border-t-0">
                        <span className="w-6 text-xs text-gray-400 font-bold tabular-nums shrink-0" aria-label={`${index + 1}º lugar`}>{index + 1}</span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: g.categoria === 'income' ? '#9ca3af' : CATEGORY_META[g.categoria].color }}
                          aria-hidden="true"
                        />
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-medium truncate">{g.descricao}</span>
                          <span className="block text-xs text-gray-400">
                            {g.categoria === 'income' ? 'Entrada' : CATEGORY_META[g.categoria].label} · {format(parseISO(g.data), 'dd/MM')}
                          </span>
                        </span>
                        <span className="text-sm font-bold tabular-nums shrink-0">{formatCurrency(g.valor)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {insights.gastosPorTag.length > 0 && (
                <div className={panelClass}>
                  <PanelHeader icon={TagIcon} title="Gasto por tag" subtitle="Quanto foi para cada tag no mês" />
                  <ul className="space-y-4">
                    {insights.gastosPorTag.slice(0, 8).map(g => (
                      <li key={g.tagId ?? 'sem-tag'}>
                        <div className="flex items-center justify-between gap-2 text-sm mb-1.5">
                          <span className="font-medium truncate">{g.tagNome}</span>
                          <span className="text-gray-300 shrink-0 tabular-nums text-xs">{formatCurrency(g.valor)} · {g.percentual.toFixed(1)}%</span>
                        </div>
                        <div className="h-2 bg-line rounded-full overflow-hidden" aria-hidden="true">
                          <div className="h-full bg-accent rounded-full" style={{ width: `${Math.min(g.percentual, 100)}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Card limits */}
          {cards.length > 0 && (
            <div className={panelClass}>
              <PanelHeader icon={CardIcon} title="Uso dos cartões no mês" subtitle="Quanto cada cartão já consumiu" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cards.map(card => (
                  <div key={card.id} className="bg-canvas border border-line rounded-2xl p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <CardThumb name={card.name} />
                      <span className="font-bold text-sm">{card.name}</span>
                    </div>
                    <CardUsage card={card} used={cardUsage[card.id] ?? 0} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'next' && <ForecastPanel month={month} />}

      {tab === 'history' && (
        <>
          {/* Monthly history */}
          <div className={panelClass}>
            <PanelHeader icon={BarChart3} title="Evolução dos últimos meses" subtitle="Entradas, gastos e saldo final de cada mês" />
            {historyData.length === 0 ? (
              <p className="text-sm text-gray-400 py-10 text-center">
                Ainda não há movimentação suficiente para montar o histórico.
              </p>
            ) : (
              <>
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={historyData} barGap={2} barCategoryGap="25%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={72}
                        tick={axisTick}
                        tickFormatter={(val: number) => compactCurrency.format(val)}
                      />
                      <RechartsTooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} {...tooltipProps} />
                      <Legend iconType="circle" iconSize={10} formatter={legendFormatter} />
                      <Bar dataKey="income" name="Entradas" fill={HISTORY_COLORS.income} radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="expenses" name="Gastos" fill={HISTORY_COLORS.expenses} radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Line
                        dataKey="balance"
                        name="Saldo final"
                        type="monotone"
                        stroke={HISTORY_COLORS.balance}
                        strokeWidth={2}
                        dot={{ r: 4, fill: '#141414', strokeWidth: 2 }}
                        activeDot={{ r: 5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <details className="mt-4 group">
                  <summary className="flex items-center min-h-[44px] text-sm text-gray-300 hover:text-white cursor-pointer select-none w-fit rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70">
                    Ver em tabela
                  </summary>
                  <div className="overflow-x-auto mt-2 rounded-2xl border border-line">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-gray-400 text-left bg-canvas">
                          <th scope="col" className="py-2.5 px-3 font-semibold">Mês</th>
                          <th scope="col" className="py-2.5 px-3 font-semibold text-right">Entradas</th>
                          <th scope="col" className="py-2.5 px-3 font-semibold text-right">Gastos</th>
                          <th scope="col" className="py-2.5 px-3 font-semibold text-right">Saldo final</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums">
                        {historyData.map(p => (
                          <tr key={p.monthKey} className="border-t border-line">
                            <th scope="row" className="py-2.5 px-3 font-medium text-left capitalize">{p.label}</th>
                            <td className="py-2.5 px-3 text-right">{formatCurrency(p.income)}</td>
                            <td className="py-2.5 px-3 text-right">{formatCurrency(p.expenses)}</td>
                            <td className={p.balance < 0 ? "py-2.5 px-3 text-right text-rose-400" : "py-2.5 px-3 text-right"}>{formatCurrency(p.balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            )}
          </div>

          <YearlyOverview />

          {/* Evolução por categoria */}
          {evolucaoData.length > 0 && evolucaoData.some(m => CATEGORY_ORDER.some(c => m[c] > 0)) && (
            <div className={panelClass}>
              <PanelHeader icon={Layers} title="Evolução por categoria" subtitle="Últimos 6 meses" />
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={evolucaoData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      width={72}
                      tick={axisTick}
                      tickFormatter={(val: number) => compactCurrency.format(val)}
                    />
                    <RechartsTooltip {...tooltipProps} />
                    <Legend iconType="circle" iconSize={10} formatter={legendFormatter} />
                    {CATEGORY_ORDER.map(cat => (
                      <Line
                        key={cat}
                        dataKey={cat}
                        name={CATEGORY_META[cat].label}
                        type="monotone"
                        stroke={CATEGORY_META[cat].color}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        activeDot={{ r: 5 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}
