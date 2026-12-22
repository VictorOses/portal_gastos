import { useState } from 'react';
import { Bell, Check, ChevronDown, ChevronRight, RefreshCw, X } from 'lucide-react';
import { motion } from 'motion/react';
import { format, subDays } from 'date-fns';
import { cn, formatCurrency, friendlyStore } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { DetectedMatch } from '../lib/detectedMatch';
import { DetectedPurchase } from '../types';
import { ModalShell } from './ModalShell';
import { CardThumb } from './CardThumb';

interface DetectedPurchasesModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: DetectedPurchase[];
  /** Mês exibido e quanto ainda pode ser guardado nele (para mostrar o efeito de incluir tudo) */
  monthKey: string;
  available: number;
  hideValues: boolean;
  /** Nome do cartão, se o usuário já ligou aquele final a um cartão */
  cardLabel: (purchase: DetectedPurchase) => string;
  /** Nome do cartão já ligado ao final (ausente = ainda não ligado, sem miniatura) */
  cardName: (purchase: DetectedPurchase) => string | undefined;
  /** Lançamento existente que o vínculo da loja aponta, por id do aviso (ausente = sem relação) */
  matches: Record<string, DetectedMatch>;
  onInclude: (purchase: DetectedPurchase) => void;
  /** Já lançada com o mesmo valor: só marca o aviso como conferido */
  onConfirmMatch: (purchase: DetectedPurchase, match: DetectedMatch) => void;
  /** Lançada com outro valor: o app pede confirmação e atualiza o lançamento */
  onUpdateMatch: (purchase: DetectedPurchase, match: DetectedMatch) => void;
  /** Escolher, na mão, o lançamento que esta loja representa */
  onLink: (purchase: DetectedPurchase) => void;
  onDiscard: (purchase: DetectedPurchase) => void;
  onRestore: (purchase: DetectedPurchase) => void;
  /** Abre as Configurações, onde fica a chave do atalho */
  onOpenSettings: () => void;
}

// Arrastar o cartão da compra: distância (px) ou velocidade (px/s) mínimas para valer como gesto
const SWIPE_DISTANCE = 100;
const SWIPE_SPEED = 600;

const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');
const sum = (list: DetectedPurchase[]) => Math.round(list.reduce((t, p) => t + p.value * 100, 0)) / 100;

/** Compras avisadas pelo atalho do iPhone, aguardando revisão. Só contam no mês depois de incluídas. */
export function DetectedPurchasesModal({
  isOpen, onClose, purchases, monthKey, available, hideValues, cardLabel, cardName, matches,
  onInclude, onConfirmMatch, onUpdateMatch, onLink, onDiscard, onRestore, onOpenSettings,
}: DetectedPurchasesModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const pending = purchases.filter(p => p.status === 'pending');
  const handled = purchases.filter(p => p.status !== 'pending');
  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const [showHandled, setShowHandled] = useState(false);

  const today = format(new Date(), 'yyyy-MM-dd');
  const yesterday = format(subDays(new Date(), 1), 'yyyy-MM-dd');
  const dayLabel = (date: string) => (date === today ? 'Hoje' : date === yesterday ? 'Ontem' : shortDate(date));
  // A lista já vem da mais nova para a mais antiga: os dias saem na mesma ordem
  const days = Array.from(new Set(pending.map(p => p.date)));

  // Ação principal do cartão: o que o botão grande (e o arrastar para a direita) faz
  const primaryLabel = (p: DetectedPurchase) => {
    const kind = matches[p.id]?.kind;
    return kind === 'same' ? 'Conferir' : kind === 'different' ? 'Atualizar valor' : 'Incluir';
  };
  const runPrimary = (p: DetectedPurchase) => {
    const match = matches[p.id];
    if (match?.kind === 'same') onConfirmMatch(p, match);
    else if (match?.kind === 'different') onUpdateMatch(p, match);
    else onInclude(p);
  };

  // Efeito no disponível: compra nova pesa o valor todo; já lançada com o mesmo valor não pesa; com outro valor, só a diferença
  const effectOf = (p: DetectedPurchase) => {
    const match = matches[p.id];
    if (match?.kind === 'same') return 0;
    if (match?.kind === 'different') return p.value - match.transaction.value;
    return p.value;
  };
  const pendingInMonthList = pending.filter(p => p.date.startsWith(monthKey));
  const pendingEffect = Math.round(pendingInMonthList.reduce((t, p) => t + effectOf(p) * 100, 0)) / 100;
  const pendingInMonth = sum(pendingInMonthList);
  const afterAll = Math.max(0, available - pendingEffect);

  const renderPurchase = (p: DetectedPurchase) => {
    const match = matches[p.id];
    const changed = match?.kind === 'different';
    const name = cardName(p);
    const store = friendlyStore(p.store);
    // Sem final não há o que mostrar do cartão: o aviso pede a escolha na inclusão
    const card = name ?? (p.cardLast4 ? cardLabel(p) : 'escolha o cartão ao incluir');
    const difference = match?.kind === 'different' ? p.value - match.transaction.value : 0;
    const PrimaryIcon = changed ? RefreshCw : Check;

    return (
      <li key={p.id} className="relative overflow-hidden rounded-2xl">
        {/* Fundo revelado ao arrastar: direita = incluir, esquerda = ignorar */}
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-between px-5 text-sm font-bold">
          <span className={changed ? 'text-info' : 'text-ok'}>✓ {primaryLabel(p)}</span>
          <span className="text-soft">Ignorar ✕</span>
        </div>
        <motion.div
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.7}
          dragSnapToOrigin
          onDragEnd={(_, info) => {
            if (info.offset.x > SWIPE_DISTANCE || info.velocity.x > SWIPE_SPEED) runPrimary(p);
            else if (info.offset.x < -SWIPE_DISTANCE || info.velocity.x < -SWIPE_SPEED) onDiscard(p);
          }}
          className={cn(
            'relative bg-raised border border-line rounded-2xl p-3.5 space-y-3',
            changed ? 'shadow-[inset_4px_0_0_rgb(var(--info))]' : 'shadow-[inset_4px_0_0_rgb(var(--ok))]',
          )}
        >
          <div className="flex items-start gap-3">
            {name
              ? <CardThumb name={name} />
              : <span aria-hidden="true" className="shrink-0 w-11 h-7 rounded-md border border-dashed border-edge text-muted grid place-items-center text-xs font-bold">?</span>}
            <div className="min-w-0 flex-1">
              <p className="font-bold break-words">{store}</p>
              <p className="text-xs text-muted">{p.time} · {card}</p>
              <span className={cn(
                'inline-block mt-1.5 rounded-full px-2 py-0.5 text-xs font-bold',
                changed ? 'bg-info/15 text-info' : 'bg-ok/15 text-ok',
              )}>
                {changed ? 'Valor mudou' : match?.kind === 'same' ? 'Já lançada' : 'Nova'}
              </span>
            </div>
            <p className="text-lg font-bold font-display tabular-nums whitespace-nowrap">{mask(p.value)}</p>
          </div>

          {match?.kind === 'same' && (
            <p className="text-xs text-ok bg-ok/10 rounded-lg px-2.5 py-2">
              Já está em “{match.linkName}” com o mesmo valor.
            </p>
          )}
          {match?.kind === 'different' && (
            <p className="text-xs text-warn bg-warn/10 rounded-lg px-2.5 py-2">
              “{match.linkName}” está lançada em <strong>{mask(match.transaction.value)}</strong>.
              O banco cobrou {mask(Math.abs(difference))} {difference > 0 ? 'a mais' : 'a menos'}.
            </p>
          )}

          <div className="grid grid-cols-[44px_1fr_1.6fr] gap-2">
            <button
              type="button"
              onClick={() => onDiscard(p)}
              aria-label={`Ignorar compra em ${store}`}
              title="Ignorar"
              className="min-h-[44px] grid place-items-center rounded-xl border border-line text-soft hover:text-ink hover:border-edge transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onLink(p)}
              aria-label={`Vincular compra em ${store} a um lançamento existente`}
              className="min-h-[44px] rounded-xl border border-line text-sm font-bold hover:border-edge transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              Vincular
            </button>
            <button
              type="button"
              onClick={() => runPrimary(p)}
              className={cn(
                'min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70',
                changed ? 'bg-info hover:bg-info/90 text-on-status' : 'bg-ok hover:bg-ok/90 text-on-status',
              )}
            >
              <PrimaryIcon className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
              {primaryLabel(p)}
            </button>
          </div>
        </motion.div>
      </li>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="detected-title"
      title="Compras detectadas"
      description={pending.length > 0
        ? `${pending.length} para revisar. Só contam no mês depois que você incluir.`
        : 'Só contam no mês depois que você incluir.'}
      icon={Bell}
    >
      <div className="p-6 space-y-5">
        {pending.length > 0 && (
          <div className="rounded-2xl border border-ok/30 bg-ok/10 p-4">
            <p className="text-xs text-soft">Total a revisar</p>
            <p className="text-3xl font-bold font-display tabular-nums text-ok">{mask(sum(pending))}</p>
            {pendingInMonth > 0 && (
              <div className="mt-3 pt-3 border-t border-ok/30 flex items-center justify-between gap-3 text-xs text-soft">
                <p>Disponível hoje<br /><strong className="text-sm tabular-nums text-ink">{mask(available)}</strong></p>
                <span aria-hidden="true">→</span>
                <p className="text-right">
                  {pendingInMonthList.length < pending.length ? 'Se incluir o deste mês' : 'Se incluir tudo'}<br />
                  <strong className="text-sm tabular-nums text-ink">{mask(afterAll)}</strong>
                </p>
              </div>
            )}
          </div>
        )}

        {pending.length === 0 && (
          <div className="text-center py-6 px-3 border border-dashed border-line rounded-xl text-muted">
            <p className="font-bold text-ink">Tudo revisado</p>
            <p className="text-sm mt-1">Novas compras aparecem aqui assim que você pagar com o cartão.</p>
          </div>
        )}

        {days.map(day => {
          const ofDay = pending.filter(p => p.date === day);
          return (
            <section key={day} aria-label={dayLabel(day)} className="space-y-2">
              <h3 className="flex justify-between text-xs font-bold uppercase tracking-wider text-muted">
                <span>{dayLabel(day)}</span>
                <span className="tabular-nums">{mask(sum(ofDay))}</span>
              </h3>
              <ul className="space-y-2">{ofDay.map(renderPurchase)}</ul>
            </section>
          );
        })}

        {handled.length > 0 && (
          <section className="border-t border-line pt-1">
            <h3>
              <button
                type="button"
                onClick={() => setShowHandled(v => !v)}
                aria-expanded={showHandled}
                className="w-full min-h-[44px] flex items-center justify-between text-sm text-muted hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 rounded-lg"
              >
                <span>Tratadas recentemente ({handled.length})</span>
                <ChevronDown className={cn('w-4 h-4 transition-transform', showHandled && 'rotate-180')} aria-hidden="true" />
              </button>
            </h3>
            {showHandled && <ul>
              {handled.map(p => (
                <li key={p.id} className="flex items-center gap-2 min-h-[44px] text-xs text-muted">
                  <span className="min-w-0 flex-1 break-words">
                    <span className="text-soft">{friendlyStore(p.store)}</span> · {mask(p.value)} · {p.status === 'included' ? 'incluída' : 'ignorada'}
                  </span>
                  {/* Incluída já virou lançamento: para desfazer, exclua o lançamento na lista do mês */}
                  {p.status === 'discarded' && (
                    <button
                      type="button"
                      onClick={() => onRestore(p)}
                      className="min-h-[44px] px-2 font-bold text-accent underline decoration-edge underline-offset-4 hover:text-ink transition-colors"
                    >
                      Voltar para pendentes
                    </button>
                  )}
                </li>
              ))}
            </ul>}
          </section>
        )}

        <div className="border-t border-line pt-1 flex items-center justify-between gap-2 text-sm text-muted">
          <p>Atalho do iPhone</p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] flex items-center gap-1 font-bold hover:text-ink transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            Configurar <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
