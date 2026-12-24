import { useRef, useState } from 'react';
import { Bell, Check, ChevronDown, ChevronRight, Layers, Loader2, MapPin, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { format, subDays } from 'date-fns';
import { cn, formatCurrency, friendlyStore } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { CATEGORIES } from '../lib/categories';
import { askCardLabel } from '../lib/cardIdentity';
import { DetectedMatch, IncludePlan, isReady, needsCard } from '../lib/detectedMatch';
import { shortPlace } from '../lib/place';
import { CreditCard, DetectedPurchase, Tag, Transaction } from '../types';
import { ModalShell } from './ModalShell';
import { CardThumb } from './CardThumb';
import { PlaceRow } from './PlaceRow';

interface DetectedPurchasesModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: DetectedPurchase[];
  /** Mês exibido e quanto ainda pode ser guardado nele (para mostrar o efeito de resolver tudo) */
  monthKey: string;
  available: number;
  /** Sua parte (0–100%) nos compartilhados do mês exibido */
  sharedPercent: number;
  hideValues: boolean;
  cards: CreditCard[];
  tags: Tag[];
  /** Nome do cartão já ligado ao aviso (ausente = ainda não se sabe) */
  cardName: (purchase: DetectedPurchase) => string | undefined;
  /** Lançamento existente que o vínculo da loja aponta, por id do aviso (ausente = sem relação) */
  matches: Record<string, DetectedMatch>;
  /** Como a compra entraria com um toque; null = precisa do formulário */
  planOf: (purchase: DetectedPurchase) => IncludePlan | null;
  /** Id do aviso sendo resolvido, ou 'all' quando são vários */
  resolving: string | null;
  onChooseCard: (purchase: DetectedPurchase, card: CreditCard) => void;
  /** Inclui direto, sem formulário */
  onInclude: (purchase: DetectedPurchase, plan: IncludePlan) => void;
  /** Abre o formulário preenchido, para mudar algo ou parcelar */
  onEdit: (purchase: DetectedPurchase) => void;
  /** Já lançada com o mesmo valor: só marca o aviso como conferido */
  onConfirmMatch: (purchase: DetectedPurchase, match: DetectedMatch) => void;
  /** Lançada com outro valor: atualiza o lançamento */
  onUpdateMatch: (purchase: DetectedPurchase, match: DetectedMatch) => void;
  /** O vínculo aponta um grupo: soma a compra nele direto */
  onAddToGroup: (purchase: DetectedPurchase, group: Transaction) => void;
  /** Mostra como o grupo fica antes de somar (grupo que se repete ou cartão ainda desconhecido) */
  onReviewGroup: (purchase: DetectedPurchase, group: Transaction) => void;
  /** Lança fora do grupo, pelo formulário */
  onSeparate: (purchase: DetectedPurchase) => void;
  /** Resolve de uma vez as que não deixam dúvida */
  onResolveAll: (purchases: DetectedPurchase[]) => void;
  /** Escolher, na mão, o grupo ou o lançamento desta loja */
  onLink: (purchase: DetectedPurchase) => void;
  /** Apaga o local (ex.: compra online feita de casa) */
  onRemovePlace: (purchase: DetectedPurchase) => void;
  onDiscard: (purchase: DetectedPurchase) => void;
  onRestore: (purchase: DetectedPurchase) => void;
  /** Abre as Configurações, onde fica a chave do atalho */
  onOpenSettings: () => void;
}

// Arrastar a linha da compra: distância (px) ou velocidade (px/s) mínimas para valer como gesto
const SWIPE_DISTANCE = 100;
const SWIPE_SPEED = 600;

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70';

const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');
const sum = (list: DetectedPurchase[]) => Math.round(list.reduce((t, p) => t + p.value * 100, 0)) / 100;

/** Compras avisadas pelo atalho do iPhone, aguardando revisão. Só contam no mês depois de incluídas. */
export function DetectedPurchasesModal({
  isOpen, onClose, purchases, monthKey, available, sharedPercent, hideValues, cards, tags, cardName, matches, planOf, resolving,
  onChooseCard, onInclude, onEdit, onConfirmMatch, onUpdateMatch, onAddToGroup, onReviewGroup, onSeparate, onResolveAll, onLink, onRemovePlace, onDiscard, onRestore, onOpenSettings,
}: DetectedPurchasesModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const pending = purchases.filter(p => p.status === 'pending');
  const handled = purchases.filter(p => p.status !== 'pending');
  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const [showHandled, setShowHandled] = useState(false);
  // Uma compra por vez mostra Editar, Vincular e Ignorar
  const [openId, setOpenId] = useState<string | null>(null);
  // Soltar o arrasto em cima de um botão não pode valer como toque nele
  const wasDragged = useRef(false);

  const today = format(new Date(), 'yyyy-MM-dd');
  const yesterday = format(subDays(new Date(), 1), 'yyyy-MM-dd');
  const dayLabel = (date: string) => (date === today ? 'Hoje' : date === yesterday ? 'Ontem' : shortDate(date));
  // A lista já vem da mais nova para a mais antiga: os dias saem na mesma ordem
  const days = Array.from(new Set(pending.map(p => p.date)));

  // Ação principal da compra: o que o botão da linha (e o arrastar para a direita) faz
  const primaryLabel = (p: DetectedPurchase) => {
    const match = matches[p.id];
    return match?.kind === 'same' ? 'Conferir' : match?.kind === 'different' ? 'Atualizar valor'
      : match?.kind === 'group' ? `Somar em ${match.transaction.description}` : 'Incluir';
  };
  /** Vai para um grupo e ainda não se sabe o cartão */
  const groupAsksCard = (p: DetectedPurchase) => {
    const match = matches[p.id];
    return match?.kind === 'group' && needsCard(match.transaction.category, cards, cardName(p));
  };
  const runPrimary = (p: DetectedPurchase) => {
    const match = matches[p.id];
    if (match?.kind === 'group') {
      const review = match.transaction.recurring || groupAsksCard(p);
      return review ? onReviewGroup(p, match.transaction) : onAddToGroup(p, match.transaction);
    }
    if (match?.kind === 'same') return onConfirmMatch(p, match);
    if (match?.kind === 'different') return onUpdateMatch(p, match);
    const plan = planOf(p);
    if (plan && !plan.needsCard) onInclude(p, plan);
    else onEdit(p);
  };

  const ready = pending.filter(p => isReady(matches[p.id], planOf(p), groupAsksCard(p)));
  const readyGroup = ready.filter(p => matches[p.id]?.kind === 'group');
  const readySame = ready.filter(p => matches[p.id]?.kind === 'same').length;
  const readyNew = ready.filter(p => !['same', 'group'].includes(matches[p.id]?.kind));

  // Efeito no disponível: compra nova pesa o valor todo; em grupo compartilhado, só a sua parte; já lançada com o mesmo valor não pesa; com outro valor, só a diferença
  const effectOf = (p: DetectedPurchase) => {
    const match = matches[p.id];
    if (match?.kind === 'same') return 0;
    if (match?.kind === 'different') return p.value - match.transaction.value;
    if (match?.kind === 'group' && match.transaction.category === 'shared') return p.value * sharedPercent / 100;
    return p.value;
  };
  const pendingInMonth = pending.filter(p => p.date.startsWith(monthKey));
  const pendingEffect = Math.round(pendingInMonth.reduce((t, p) => t + effectOf(p) * 100, 0)) / 100;
  const afterAll = Math.max(0, available - pendingEffect);

  const renderPurchase = (p: DetectedPurchase) => {
    const match = matches[p.id];
    const plan = planOf(p);
    const isNew = !match || match.kind === 'none';
    const changed = match?.kind === 'different';
    const group = match?.kind === 'group' ? match.transaction : undefined;
    const similar = match?.kind === 'none' || match?.kind === 'group' ? match.similar : undefined;
    const name = cardName(p);
    const store = friendlyStore(p.store);
    const askCard = (isNew && !!plan?.needsCard) || groupAsksCard(p);
    const isOpenRow = openId === p.id;
    const isBusy = resolving === p.id;
    const tagName = tags.find(t => t.id === plan?.draft.tagId)?.name;
    const PrimaryIcon = isBusy ? Loader2 : changed ? RefreshCw : group ? Layers : Check;
    const tone = changed ? 'text-warn' : group ? 'text-accent' : isNew ? 'text-ok' : 'text-soft';

    const detail = match?.kind === 'same' ? `Já lançada em “${match.linkName}”`
      : match?.kind === 'different' ? `“${match.linkName}” está em ${mask(match.transaction.value)}`
      : similar ? `Pode já estar em “${similar}”`
      : group ? [`Soma em “${group.description}”`, group.recurring && 'repete todo mês'].filter(Boolean).join(' · ')
      : [
        p.time,
        // O que foge do comum aparece: outro nome (do vínculo) ou outra categoria que não o cartão de crédito
        plan && plan.draft.description !== store && `“${plan.draft.description}”`,
        plan && plan.category !== 'credit' && CATEGORIES[plan.category].label,
        tagName,
      ].filter(Boolean).join(' · ');

    const actionClass = cn(
      'min-h-[44px] px-1.5 leading-tight rounded-xl border border-line bg-surface text-sm font-bold text-soft hover:text-ink hover:border-edge transition-colors disabled:opacity-50',
      FOCUS,
    );

    return (
      <li key={p.id} className="relative overflow-hidden rounded-2xl">
        {/* Fundo revelado ao arrastar: direita = ação principal, esquerda = ignorar */}
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-between px-5 gap-3 text-sm font-bold">
          <span className={cn('min-w-0 truncate', tone)}>✓ {primaryLabel(p)}</span>
          <span className="text-soft">Ignorar ✕</span>
        </div>
        <motion.div
          drag={resolving ? false : 'x'}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.7}
          dragSnapToOrigin
          onPointerDownCapture={() => { wasDragged.current = false; }}
          onDragStart={() => { wasDragged.current = true; }}
          onClickCapture={e => {
            if (!wasDragged.current) return;
            wasDragged.current = false;
            e.preventDefault();
            e.stopPropagation();
          }}
          onDragEnd={(_, info) => {
            if (info.offset.x > SWIPE_DISTANCE || info.velocity.x > SWIPE_SPEED) runPrimary(p);
            else if (info.offset.x < -SWIPE_DISTANCE || info.velocity.x < -SWIPE_SPEED) onDiscard(p);
          }}
          className="relative bg-raised border border-line rounded-2xl"
        >
          <div className="flex items-center gap-1 pr-2">
            <button
              type="button"
              onClick={() => setOpenId(isOpenRow ? null : p.id)}
              aria-expanded={isOpenRow}
              className={cn('flex-1 min-w-0 min-h-[64px] flex items-center gap-3 pl-3 pr-1 py-2 text-left rounded-2xl', FOCUS)}
            >
              {name
                ? <CardThumb name={name} className="w-11" />
                : <span aria-hidden="true" className="shrink-0 w-11 h-7 rounded-md border border-dashed border-edge text-muted grid place-items-center text-xs font-bold">?</span>}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold leading-snug break-words">{store}</span>
                <span className={cn('block text-xs', changed || similar ? 'text-warn' : group ? 'font-semibold text-accent' : 'text-muted')}>
                  {detail}
                  {p.place && (
                    <>
                      {' · '}
                      <span className="inline-block max-w-full truncate align-bottom">
                        <MapPin className="inline w-3 h-3 -mt-0.5 mr-1" aria-hidden="true" /><span className="sr-only">Local: </span>{shortPlace(p.place)}
                      </span>
                    </>
                  )}
                </span>
                {name && <span className="sr-only">Cartão {name}</span>}
              </span>
              <span className="font-bold font-display tabular-nums whitespace-nowrap">{mask(p.value)}</span>
            </button>
            {!askCard && (
              <button
                type="button"
                onClick={() => runPrimary(p)}
                disabled={resolving !== null}
                aria-label={`${primaryLabel(p)}: ${store}`}
                title={primaryLabel(p)}
                className={cn(
                  'shrink-0 w-11 h-11 grid place-items-center rounded-xl transition-colors',
                  tone,
                  changed ? 'bg-warn/15 hover:bg-warn/25' : group ? 'bg-accent/15 hover:bg-accent/25' : isNew ? 'bg-ok/15 hover:bg-ok/25' : 'bg-ink/10 hover:bg-ink/15',
                  resolving && !isBusy && 'opacity-50',
                  FOCUS,
                )}
              >
                <PrimaryIcon className={cn('w-4 h-4', isBusy && 'animate-spin')} strokeWidth={3} aria-hidden="true" />
              </button>
            )}
          </div>

          {askCard && (
            <div role="group" aria-label={`Cartão da compra em ${store}`} className="px-3 pb-3">
              <p className="text-xs text-soft">{askCardLabel(p)}</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {cards.map(card => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onChooseCard(p, card)}
                    className={cn('min-h-[44px] max-w-full flex items-center gap-2 pl-2 pr-3 rounded-xl border border-edge text-sm font-semibold text-left hover:bg-ink/5 transition-colors', FOCUS)}
                  >
                    <CardThumb name={card.name} size="sm" />
                    <span className="min-w-0 break-words">{card.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isOpenRow && p.place && (
            <div className="px-2.5 pb-1.5">
              <PlaceRow place={p.place} onRemove={() => onRemovePlace(p)} disabled={resolving !== null} />
            </div>
          )}
          {isOpenRow && (
            <div className="grid grid-cols-3 gap-1.5 px-2.5 pb-2.5">
              {/* Já existe um lançamento: o formulário cria outro, e o nome do botão diz isso */}
              <button type="button" disabled={resolving !== null} onClick={() => (group ? onSeparate(p) : onEdit(p))} className={actionClass}>{isNew ? 'Editar' : group ? 'Incluir separada' : 'Incluir nova'}</button>
              <button type="button" disabled={resolving !== null} onClick={() => onLink(p)} className={actionClass}>{group ? 'Trocar vínculo' : 'Vincular'}</button>
              <button type="button" disabled={resolving !== null} onClick={() => onDiscard(p)} className={actionClass}>Ignorar</button>
            </div>
          )}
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
      description={pending.length > 0 ? `${pending.length} para revisar · ${mask(sum(pending))}` : 'Nada para revisar'}
      icon={Bell}
    >
      <div className="p-4 sm:p-6 space-y-5">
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
              <h3 className="flex justify-between text-sm font-bold text-muted">
                <span>{dayLabel(day)}</span>
                <span className="tabular-nums">{mask(sum(ofDay))}</span>
              </h3>
              <ul className="space-y-2">{ofDay.map(renderPurchase)}</ul>
            </section>
          );
        })}

        {pendingInMonth.length > 0 && (
          <p className="text-sm text-muted">
            Disponível para guardar: <span className="tabular-nums">{mask(available)}</span> hoje,{' '}
            <strong className="tabular-nums text-ink">{mask(afterAll)}</strong> depois de resolver{' '}
            {pendingInMonth.length < pending.length ? 'as deste mês' : 'tudo'}.
          </p>
        )}

        {handled.length > 0 && (
          <section className="border-t border-line pt-1">
            <h3>
              <button
                type="button"
                onClick={() => setShowHandled(v => !v)}
                aria-expanded={showHandled}
                className={cn('w-full min-h-[44px] flex items-center justify-between text-sm text-muted hover:text-ink transition-colors rounded-lg', FOCUS)}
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
            className={cn('min-h-[44px] flex items-center gap-1 font-bold hover:text-ink transition-colors rounded-lg', FOCUS)}
          >
            Configurar <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Fica à vista enquanto a lista rola. Com uma só, o botão da própria linha basta */}
      {ready.length > 1 && (
        <div
          className="sticky bottom-0 z-10 bg-surface border-t border-line px-4 sm:px-6 pt-3"
          style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={() => onResolveAll(ready)}
            disabled={resolving !== null}
            className={cn('w-full min-h-[52px] px-3 py-1.5 rounded-2xl bg-accent-solid hover:bg-accent-solid-hover text-on-accent transition-colors disabled:opacity-60', FOCUS)}
          >
            <span className="block font-bold">{resolving === 'all' ? 'Resolvendo…' : `Resolver ${ready.length} prontas`}</span>
            <span className="block text-xs">
              {[
                readyNew.length > 0 && `${readyNew.length} ${readyNew.length === 1 ? 'nova' : 'novas'} (${mask(sum(readyNew))})`,
                readyGroup.length > 0 && `${readyGroup.length} em ${readyGroup.length === 1 ? 'grupo' : 'grupos'} (${mask(sum(readyGroup))})`,
                readySame > 0 && `${readySame} já ${readySame === 1 ? 'lançada' : 'lançadas'}`,
              ].filter(Boolean).join(' · ')}
            </span>
          </button>
        </div>
      )}
    </ModalShell>
  );
}
