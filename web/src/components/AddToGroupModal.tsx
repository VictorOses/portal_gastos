import { useEffect, useState } from 'react';
import { Layers, MapPin, Repeat } from 'lucide-react';
import { friendlyStore, formatCurrency } from '../lib/utils';
import { askCardLabel } from '../lib/cardIdentity';
import { useModal } from '../hooks/useModal';
import { CATEGORIES } from '../lib/categories';
import { sumValues } from '../lib/reconcile';
import { CreditCard, DetectedPurchase, Transaction } from '../types';
import { CardPicker } from './CardPicker';
import { ModalShell } from './ModalShell';

interface AddToGroupModalProps {
  purchase: DetectedPurchase | null;
  /** Lançamento agrupado que recebe a compra */
  group: Transaction | null;
  cards: CreditCard[];
  /** Cartão da compra, se já se sabe */
  card?: CreditCard;
  /** O cartão precisa ser escolhido antes */
  asksCard: boolean;
  /** A loja já aponta para este grupo: não há o que lembrar */
  isLinked: boolean;
  hideValues: boolean;
  busy: boolean;
  onChooseCard: (card: CreditCard) => void;
  onConfirm: (remember: boolean) => void;
  /** Abre o formulário para lançar fora do grupo */
  onSeparate: () => void;
  onBack: () => void;
  onClose: () => void;
}

const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');
const count = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`;
const secondaryClass = 'w-full min-h-[44px] text-sm rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70';

/** Mostra como o grupo fica antes de somar a compra detectada nele */
export function AddToGroupModal({
  purchase, group, cards, card, asksCard, isLinked, hideValues, busy, onChooseCard, onConfirm, onSeparate, onBack, onClose,
}: AddToGroupModalProps) {
  const isOpen = !!purchase && !!group;
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [remember, setRemember] = useState(true);

  useEffect(() => {
    if (isOpen) setRemember(true);
  }, [isOpen]);

  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const store = purchase ? friendlyStore(purchase.store) : '';
  const items = group?.items?.length ?? 0;

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="add-to-group-title"
      title={`Somar em “${group?.description ?? ''}”`}
      description={group ? CATEGORIES[group.category].label : undefined}
      descriptionId="add-to-group-desc"
      icon={Layers}
    >
      {purchase && group && (
        <div className="p-4 sm:p-6 space-y-4">
          <dl className="bg-canvas border border-line rounded-2xl px-4 divide-y divide-line text-sm">
            <div className="flex justify-between gap-3 py-2.5">
              <dt>Agora, {count(items)}</dt>
              <dd className="tabular-nums whitespace-nowrap">{mask(group.value)}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2.5">
              <dt className="min-w-0">
                <span className="block font-bold break-words">{store}</span>
                <span className="block text-xs text-muted">{[shortDate(purchase.date), card?.name].filter(Boolean).join(' · ')}</span>
              </dt>
              <dd className="font-bold text-ok tabular-nums whitespace-nowrap">+ {mask(purchase.value)}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2.5 text-base font-bold">
              <dt>Fica com {count(items + 1)}</dt>
              <dd className="tabular-nums whitespace-nowrap">{mask(sumValues([group.value, purchase.value]))}</dd>
            </div>
          </dl>

          {asksCard && (
            <CardPicker
              cards={cards}
              value=""
              onChange={id => {
                const chosen = cards.find(c => c.id === id);
                if (chosen) onChooseCard(chosen);
              }}
              label={askCardLabel(purchase)}
            />
          )}

          {group.recurring && (
            <p className="flex gap-2.5 text-sm rounded-2xl bg-warn/10 px-4 py-3">
              <Repeat className="w-4 h-4 mt-0.5 shrink-0 text-warn" aria-hidden="true" />
              <span>
                <strong>Este grupo se repete todo mês.</strong> A compra também será copiada para os próximos meses. Se foi uma compra única, prefira incluir separada.
              </span>
            </p>
          )}

          {purchase.place && (
            <p className="flex gap-2.5 text-sm text-muted">
              <MapPin className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              O local da compra não fica guardado, porque itens de grupo não têm local.
            </p>
          )}

          {!isLinked && (
            <label className="flex items-center gap-3 min-h-[44px] cursor-pointer">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="w-6 h-6 shrink-0 accent-accent-solid" />
              <span className="min-w-0">
                <span className="block text-sm font-bold">Lembrar esta loja</span>
                <span className="block text-xs text-muted break-words">As próximas compras de {store} já sugerem “{group.description}”</span>
              </span>
            </label>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => onConfirm(remember && !isLinked)}
              disabled={busy || asksCard}
              className="w-full min-h-[52px] px-4 py-2 rounded-2xl font-bold break-words bg-accent-solid hover:bg-accent-solid-hover text-on-accent transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              {busy ? 'Somando…' : asksCard ? 'Escolha o cartão' : `Somar em ${group.description}`}
            </button>
            {group.recurring && (
              <button type="button" onClick={onSeparate} disabled={busy} className={`${secondaryClass} font-bold border border-edge hover:bg-ink/5`}>
                Incluir separada
              </button>
            )}
            <button type="button" onClick={onBack} disabled={busy} className={`${secondaryClass} text-soft hover:text-ink`}>Voltar</button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
