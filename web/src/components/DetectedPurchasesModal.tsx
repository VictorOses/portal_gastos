import { Bell } from 'lucide-react';
import { formatCurrency } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { DetectedPurchase } from '../types';
import { ModalShell } from './ModalShell';
import { CaptureKeySettings } from './CaptureKeySettings';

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
  onInclude: (purchase: DetectedPurchase) => void;
  onDiscard: (purchase: DetectedPurchase) => void;
  onRestore: (purchase: DetectedPurchase) => void;
}

const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');
const sum = (list: DetectedPurchase[]) => Math.round(list.reduce((t, p) => t + p.value * 100, 0)) / 100;

/** Compras avisadas pelo atalho do iPhone, aguardando revisão. Só contam no mês depois de incluídas. */
export function DetectedPurchasesModal({
  isOpen, onClose, purchases, monthKey, available, hideValues, cardLabel, onInclude, onDiscard, onRestore,
}: DetectedPurchasesModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const pending = purchases.filter(p => p.status === 'pending');
  const handled = purchases.filter(p => p.status !== 'pending');
  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));

  const pendingInMonth = sum(pending.filter(p => p.date.startsWith(monthKey)));
  const afterAll = Math.max(0, available - pendingInMonth);

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="detected-title"
      title="Compras detectadas"
      description="Avisos do atalho do iPhone. Só contam no mês depois que você incluir."
      icon={Bell}
    >
      <div className="p-6 space-y-5">
        {pending.length > 0 && (
          <p className="text-sm text-indigo-100 bg-indigo-950/60 border border-accent/30 rounded-xl px-3 py-2">
            Pendentes: <strong>{mask(sum(pending))}</strong>
            {pendingInMonth > 0 && (
              <> · se incluir o que é deste mês, o disponível para guardar vai de {mask(available)} para <strong>{mask(afterAll)}</strong></>
            )}
          </p>
        )}

        {pending.length === 0 && (
          <div className="text-center py-6 px-3 border border-dashed border-line rounded-xl text-gray-400">
            <p className="font-bold text-white">Tudo revisado</p>
            <p className="text-sm mt-1">Novas compras aparecem aqui assim que você pagar com o cartão.</p>
          </div>
        )}

        <ul className="space-y-2">
          {pending.map(p => (
            <li key={p.id} className="bg-canvas border border-line rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">{p.store}</p>
                  <p className="text-xs text-gray-400">{cardLabel(p)} · {shortDate(p.date)} às {p.time}</p>
                </div>
                <p className="font-bold font-display tabular-nums whitespace-nowrap">{mask(p.value)}</p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onDiscard(p)}
                  className="min-h-[44px] px-4 rounded-xl border border-line bg-raised text-sm font-bold text-gray-300 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  Ignorar
                </button>
                <button
                  type="button"
                  onClick={() => onInclude(p)}
                  className="min-h-[44px] min-w-[110px] px-4 rounded-xl bg-accent-solid hover:bg-accent-solid-hover text-sm font-bold text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  Incluir
                </button>
              </div>
            </li>
          ))}
        </ul>

        {handled.length > 0 && (
          <section aria-labelledby="detected-handled" className="border-t border-line pt-3">
            <h3 id="detected-handled" className="text-xs font-bold uppercase tracking-wider text-gray-400">Tratadas recentemente</h3>
            <ul>
              {handled.map(p => (
                <li key={p.id} className="flex items-center gap-2 min-h-[44px] text-xs text-gray-400">
                  <span className="min-w-0 flex-1 break-words">
                    <span className="text-gray-300">{p.store}</span> · {mask(p.value)} · {p.status === 'included' ? 'incluída' : 'ignorada'}
                  </span>
                  {/* Incluída já virou lançamento: para desfazer, exclua o lançamento na lista do mês */}
                  {p.status === 'discarded' && (
                    <button
                      type="button"
                      onClick={() => onRestore(p)}
                      className="min-h-[44px] px-2 font-bold text-accent-soft hover:text-white transition-colors"
                    >
                      Voltar para pendentes
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="detected-key" className="border-t border-line pt-4 space-y-3">
          <h3 id="detected-key" className="text-sm font-bold font-display">Atalho do iPhone</h3>
          <CaptureKeySettings />
        </section>
      </div>
    </ModalShell>
  );
}
