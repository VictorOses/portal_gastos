import { Bell } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency } from '../lib/utils';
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
            <li key={p.id} className="relative overflow-hidden rounded-2xl">
              {/* Fundo revelado ao arrastar: direita = incluir, esquerda = ignorar */}
              <div aria-hidden="true" className="absolute inset-0 flex items-center justify-between px-5 text-sm font-bold">
                <span className="text-white">✓ {primaryLabel(p)}</span>
                <span className="text-gray-300">Ignorar ✕</span>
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
                className="relative bg-canvas border border-line rounded-2xl p-3.5 space-y-3"
              >
              <div className="flex items-start gap-3">
                {cardName(p) && <CardThumb name={cardName(p)!} />}
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">{p.store}</p>
                  <p className="text-xs text-gray-400">{cardLabel(p)} · {shortDate(p.date)} às {p.time}</p>
                </div>
                <p className="font-bold font-display tabular-nums whitespace-nowrap">{mask(p.value)}</p>
              </div>
              {matches[p.id]?.kind === 'same' && (
                <p className="text-xs font-bold text-emerald-300 bg-emerald-400/10 rounded-lg px-2.5 py-1.5">
                  Já lançado em “{matches[p.id].linkName}” com o mesmo valor.
                </p>
              )}
              {matches[p.id]?.kind === 'different' && (
                <p className="text-xs font-bold text-amber-200 bg-amber-400/10 rounded-lg px-2.5 py-1.5">
                  “{matches[p.id].linkName}” está em {mask((matches[p.id] as Extract<DetectedMatch, { transaction: unknown }>).transaction.value)}, mas o banco cobrou {mask(p.value)}.
                </p>
              )}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onDiscard(p)}
                  aria-label={`Ignorar compra em ${p.store}`}
                  className="min-h-[44px] px-2 -ml-2 rounded-lg text-sm font-bold text-gray-400 underline underline-offset-4 decoration-gray-600 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  Ignorar
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onLink(p)}
                    aria-label={`Vincular compra em ${p.store} a um lançamento existente`}
                    className="min-h-[44px] px-3.5 rounded-xl border border-accent/60 text-sm font-bold text-accent-soft hover:bg-accent/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                  >
                    Vincular
                  </button>
                  <button
                    type="button"
                    onClick={() => runPrimary(p)}
                    className="min-h-[44px] min-w-[110px] px-4 rounded-xl bg-accent-solid hover:bg-accent-solid-hover text-sm font-bold text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                  >
                    {primaryLabel(p)}
                  </button>
                </div>
              </div>
              </motion.div>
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

        <div className="border-t border-line pt-3 flex items-center gap-2">
          <p className="flex-1 text-xs text-gray-400">A chave e o passo a passo do atalho do iPhone ficam em Configurações.</p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] px-3 rounded-xl border border-line bg-raised text-sm font-bold hover:border-zinc-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            Configurar atalho
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
