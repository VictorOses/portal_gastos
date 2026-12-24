/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense, type ReactNode } from 'react';
import {
  Bell,
  Handshake,
  Check,
  RefreshCw,
  X,
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  MonitorUp,
  Loader2,
  Search,
  SlidersHorizontal
} from 'lucide-react';
import { format, addMonths, subMonths } from 'date-fns';
import { merchantKey } from './lib/reconcile';
import { ptBR } from 'date-fns/locale';
import { cn, formatCurrency, friendlyStore, parseAmount } from './lib/utils';
import { api, ApiError, configureApi, isMockApi } from './lib/api';
import { downloadFile, readBrowserData } from './lib/backup';
import { CATEGORIES, CATEGORY_ORDER } from './lib/categories';
import { useLocalStorageState } from './hooks/useLocalStorageState';
import { useMediaQuery, WIDE_SCREEN } from './hooks/useMediaQuery';
import { useTheme } from './hooks/useTheme';
import { ThemeChoice } from './lib/theme';
import { registerActivity, useInactivityLogout } from './hooks/useInactivityLogout';
import { usePortalData } from './hooks/usePortalData';
import { useDetectedPurchases } from './hooks/useDetectedPurchases';
import { carregarEstadoPush, EstadoPush } from './lib/push';
import { AppState, Category, CreditCard, DetectedPurchase, InvoiceLink, MonthView, SearchHit, Session, Transaction, TransactionDraft } from './types';

// Components
import { BalanceSummary } from './components/BalanceSummary';
import { CanIBuyModal } from './components/CanIBuyModal';
import { AskModal } from './components/AskModal';
import { SearchModal } from './components/SearchModal';
import { monthKeyToDate, valueOnCard } from './lib/finance';
import { MonthNote } from './components/MonthNote';
import { BottomTabBar, MainView } from './components/BottomTabBar';
import { AppLogo } from './components/AppLogo';
import { SideNav } from './components/SideNav';
import { CategoryButton } from './components/CategoryButton';
import { Section } from './components/Section';
import { BackButton, CardsView } from './components/CardsView';
import { CardModal } from './components/CardModal';
import { DayList } from './components/DayList';
import { MonthPickerModal } from './components/MonthPickerModal';
import { TagsModal } from './components/TagsModal';
import { SalaryModal } from './components/SalaryModal';
import { DataModal, ImportOutcome } from './components/DataModal';
import { UsersModal } from './components/UsersModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { ReconcileView } from './components/ReconcileView';
import { useReconciliation } from './hooks/useReconciliation';
import { LoginScreen } from './components/LoginScreen';
import { Confetti } from './components/Confetti';
import { PigPeek } from './components/Pig';
import { changeEvent, earnEvent, moodOf, PigEvent, reliefEvent, spendEvent } from './lib/pig';
import { AVAILABLE_HIGH, AVAILABLE_MEDIUM } from './lib/affordability';
import { SharedSummary } from './components/SharedSummary';
import { NewTransactionModal } from './components/NewTransactionModal';
import { AddToGroupModal } from './components/AddToGroupModal';
import { DetectedPurchasesModal } from './components/DetectedPurchasesModal';
import { SettingsModal } from './components/SettingsModal';
import { LinkTransactionModal } from './components/LinkTransactionModal';
import { useDetectedMatches } from './hooks/useDetectedMatches';
import { DetectedMatch, draftWithItem, draftWithoutItem, draftWithValue, GroupItem, IncludePlan, isGroup, itemFor, linkOf, needsCard, planInclude } from './lib/detectedMatch';
import { cardOfIdentifier, identifierOf } from './lib/cardIdentity';
import { MoreModal } from './components/MoreModal';
import { AccessKeyInvite } from './components/AccessKeyInvite';
import { AccessKeysModal } from './components/AccessKeysModal';
import { Passkey, usePasskey } from './hooks/usePasskey';
import { wasInvited } from './lib/passkey';
import { ReceivedSection } from './components/ReceivedSection';
import { SharingModal } from './components/SharingModal';
import { SectionsModal } from './components/SectionsModal';
import { SortableItem } from './components/SortableItem';
import { CurrencyInput } from './components/CurrencyInput';
import { Reorder, AnimatePresence, motion, type PanInfo } from 'motion/react';
import { Toaster, toast } from 'sonner';
import { SwipeHint } from './components/SwipeHint';

// Charts (recharts) are only downloaded when the dashboard is opened
const DashboardView = lazy(() => import('./components/DashboardView'));

const AUTH_KEY = 'portal_gastos_auth';
const LAST_BACKUP_KEY = 'portal_gastos_last_backup';
const MIGRATED_KEY = 'portal_gastos_migrado_em';
const HIDE_VALUES_KEY = 'portal_gastos_ocultar_valores';
const SECTION_ORDER_KEY = 'portal_gastos_ordem_secoes';
/** Memória antiga, só deste aparelho: hoje a identificação fica na conta, dentro do cartão */
const CARD_BY_LAST4_KEY = 'portal_gastos_cartao_por_final';
const SWIPE_HINT_KEY = 'portal_gastos_dica_swipe_vista';
const PIG_KEY = 'portal_gastos_porquinho';
const LIST_VIEW_KEY = 'portal_gastos_lista_por_dia';
// Trocar de mês arrastando: distância (px) ou velocidade (px/s) mínimas (mesmo critério do cartão de compra detectada)
const SWIPE_DISTANCE = 100;
const SWIPE_SPEED = 600;
// Elementos onde arrastar seleciona texto ou move controle: o gesto de troca de mês é ignorado neles
const SWIPE_IGNORE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [role="slider"], [data-no-swipe]';

/** Nomes de loja vêm em maiúsculas do banco; como sugestão de descrição ficam mais legíveis em "Nome Próprio" */
/** Linha de detalhes dos avisos: "Mercado · R$ 86,40 · Nubank" */
const details = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

/** Aviso de remoção ou de algo que saiu da tela (vermelho) */
/** Compra detectada já resolvida, com o que o "Desfazer" precisa */
interface ResolvedPurchase {
  purchase: DetectedPurchase;
  /** Lançamento criado para ela */
  transactionId?: string;
  /** Lançamento que já existia e ganhou o local dela */
  placedOn?: Transaction;
  /** Grupo em que entrou, e o item que ela virou */
  grouped?: { id: string; item: GroupItem };
  /** Vínculo da loja criado agora, e o que valia antes dele */
  linked?: { saved: InvoiceLink; before?: InvoiceLink };
}

const removedToast = (title: string, options: Parameters<typeof toast>[1]) =>
  toast(title, { ...options, className: 'toast-removed', icon: <X size={20} strokeWidth={3} /> });

const isValidSession = (value: unknown): value is Session => {
  const s = value as Session | null;
  return !!s && !!s.user && new Date(s.expiresAt) > new Date();
};

export default function App() {
  const { theme, choice, changeTheme } = useTheme();
  const passkey = usePasskey();
  const [invitePasskey, setInvitePasskey] = useState(false);
  const [storedSession, setSession] = useLocalStorageState<Session | null>(AUTH_KEY, null);
  const session = isValidSession(storedSession) ? storedSession : null;

  // No modo mock, identifica o usuário simulado; na API real a sessão vai por cookie httpOnly.
  // Em ambos os casos, um 401 inesperado da API encerra a sessão.
  configureApi(session?.token ?? null, () => {
    setSession(null);
    toast.error('Sua sessão expirou. Entre novamente.');
  });

  const logout = () => {
    setSession(null);
    api.logout().catch(() => {}); // já desloga localmente mesmo se a chamada falhar
  };

  // Sem uso por 20 min: encerra a sessão (também confere ao reabrir a aba/celular)
  useInactivityLogout(!!session, () => {
    logout();
    toast.info('Sessão encerrada por inatividade. Entre novamente.');
  });

  // No celular os avisos ficam no topo, longe do botão de novo lançamento e da barra de abas
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 600px)');
    const update = () => setIsNarrow(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return (
    <>
      {session ? (
        <Portal
          session={session}
          onLogout={logout}
          themeChoice={choice}
          onChangeTheme={changeTheme}
          passkey={passkey}
          invitePasskey={invitePasskey}
          onInviteClosed={() => setInvitePasskey(false)}
        />
      ) : (
        <LoginScreen
          passkey={passkey}
          onAuthenticated={(s, withPasskey) => {
            setInvitePasskey(!withPasskey && passkey.available && passkey.mark?.userId !== s.user.id && !wasInvited());
            registerActivity(); // antes de ativar a sessão, para não herdar uma atividade antiga
            setSession(s);
            toast.success(`Bem-vindo(a), ${s.user.name.split(' ')[0]}!`);
          }}
        />
      )}
      {/* Cores por tipo em index.css */}
      <Toaster
        theme={theme}
        position={isNarrow ? 'top-center' : 'bottom-right'}
        closeButton
        icons={{
          success: <Check size={20} strokeWidth={3} />,
          info: <RefreshCw size={18} strokeWidth={2.5} />,
          warning: <AlertTriangle size={18} strokeWidth={2.5} />,
          error: <X size={20} strokeWidth={3} />,
        }}
      />
    </>
  );
}

interface PortalProps {
  passkey: Passkey;
  /** Acabou de entrar com a senha e pode ativar a biometria */
  invitePasskey: boolean;
  onInviteClosed: () => void;
  session: Session;
  onLogout: () => void;
  themeChoice: ThemeChoice;
  onChangeTheme: (choice: ThemeChoice) => void;
}

function Portal({ passkey, invitePasskey, onInviteClosed, session, onLogout, themeChoice, onChangeTheme }: PortalProps) {
  const [currentView, setCurrentView] = useState<MainView>('home');
  // Cartões, tags e usuários são só do administrador. No modo offline (um único usuário local) tudo fica disponível.
  const canManage = isMockApi || session.user.isAdmin === true;
  /** Cartão aberto na tela de cartões; vazio = a lista */
  const [openCardId, setOpenCardId] = useState('');
  const [cardForm, setCardForm] = useState<{ card?: CreditCard } | null>(null);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  /** Computador: categoria mostrada no painel ('received' = o que outra pessoa divide com você); null = todos os lançamentos, por dia */
  const [panelCategory, setPanelCategory] = useState<Category | 'received' | null>(null);
  const [isSharingOpen, setIsSharingOpen] = useState(false);
  /** Lançamentos por dia em vez de por categoria (preferência deste navegador) */
  const [listByDay, setListByDay] = useLocalStorageState(LIST_VIEW_KEY, false);
  const [isTagsModalOpen, setIsTagsModalOpen] = useState(false);
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [isDataModalOpen, setIsDataModalOpen] = useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [isAccessKeysOpen, setIsAccessKeysOpen] = useState(false);
  const [isInviteReady, setIsInviteReady] = useState(false);
  const [isChangePasswordModalOpen, setIsChangePasswordModalOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  // Dica "deslize para trocar de mês": mostrada uma única vez neste navegador
  const [swipeHintSeen, setSwipeHintSeen] = useLocalStorageState(SWIPE_HINT_KEY, false);
  const dismissSwipeHint = useCallback(() => setSwipeHintSeen(true), [setSwipeHintSeen]);
  // Um gesto que começa num campo de texto não troca de mês (ex.: selecionar texto na anotação)
  const swipeStartedOnControl = useRef(false);
  const [lastBackupAt, setLastBackupAt] = useLocalStorageState<string | null>(LAST_BACKUP_KEY, null);
  const [migratedAt, setMigratedAt] = useLocalStorageState<string | null>(MIGRATED_KEY, null);
  const [hideMigrationBanner, setHideMigrationBanner] = useState(false);
  const [salaryDraft, setSalaryDraft] = useState('');
  const [previousBalanceDraft, setPreviousBalanceDraft] = useState('');
  const [isPreviousBalanceFocused, setIsPreviousBalanceFocused] = useState(false);
  // Seções abertas (preferência deste navegador)
  // Não fica salvo: ao abrir o app e ao trocar de mês, todas as seções começam recolhidas
  const [openSections, setOpenSections] = useState<Category[]>([]);
  // Modo de organizar: os cards tremem e podem ser arrastados
  const [isArranging, setIsArranging] = useState(false);
  // Esconder valores em dinheiro (preferência deste navegador)
  const [hideValues, setHideValues] = useLocalStorageState(HIDE_VALUES_KEY, false);
  const [isSalaryFocused, setIsSalaryFocused] = useState(false);
  // null = fechado; category null = o usuário escolhe no formulário
  const [newTransaction, setNewTransaction] = useState<{ category: Category | null; cardId?: string } | null>(null);
  const [isSectionsModalOpen, setIsSectionsModalOpen] = useState(false);
  // Ordem das seções (preferência deste navegador); categorias novas entram no fim
  const [savedOrder, setSavedOrder] = useLocalStorageState<Category[]>(SECTION_ORDER_KEY, CATEGORY_ORDER);
  const sectionOrder = [
    ...savedOrder.filter(c => CATEGORY_ORDER.includes(c)),
    ...CATEGORY_ORDER.filter(c => !savedOrder.includes(c)),
  ];

  const monthKey = format(currentMonth, 'yyyy-MM');
  /** Troca de mês recolhendo as seções; a busca pede para deixar aberta a do lançamento */
  /** Para que lado o mês deslizou: a lista entra pelo mesmo lado */
  const [monthSlide, setMonthSlide] = useState<'slide-next' | 'slide-previous' | ''>('');
  /** Último lançamento salvo, para a lista mostrar onde ele ficou */
  const [savedTransaction, setSavedTransaction] = useState<{ id: string } | null>(null);
  const changeMonth = (date: Date, open: Category[] = []) => {
    setMonthSlide(date > currentMonth ? 'slide-next' : 'slide-previous');
    setCurrentMonth(date);
    setOpenSections(open);
    setIsArranging(false);
  };
  const data = usePortalData(session.user.id, monthKey);
  const { month, cards, tags } = data;
  const isWide = useMediaQuery(WIDE_SCREEN);
  // No computador a lista e o cartão ficam lado a lado: sempre há um aberto
  const openCard = cards.find(c => c.id === openCardId) ?? (isWide ? cards[0] : undefined);
  const goTo = (view: MainView) => {
    setCurrentView(view);
    window.scrollTo(0, 0);
  };
  const showCard = (cardId: string) => {
    setOpenCardId(cardId);
    goTo('cards');
  };
  /** Com o cartão, ele é sugerido para o arquivo; '' = faturas de todos */
  const openReconcile = (cardId: string) => {
    setOpenCardId(cardId);
    goTo('reconcile');
  };
  const reconciliation = useReconciliation(currentView === 'reconcile', monthKey, month);

  // Compras avisadas pelo atalho do iPhone (sem API não há aviso: no modo offline o sino nem aparece)
  const detected = useDetectedPurchases(!isMockApi);
  // Estado das notificações push, só para o indicador do sino (o toggle fica em Configurações)
  const [pushEstado, setPushEstado] = useState<EstadoPush | null>(null);
  useEffect(() => {
    if (isMockApi) return;
    carregarEstadoPush().then(setPushEstado);
  }, []);
  const [isDetectedOpen, setIsDetectedOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBuyOpen, setIsBuyOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAskOpen, setIsAskOpen] = useState(false);
  // "Pergunte ao app" só aparece se o servidor tiver a IA configurada
  const [canAsk, setCanAsk] = useState(false);
  useEffect(() => {
    api.getAskStatus().then(s => setCanAsk(s.available)).catch(() => {});
  }, []);
  // Lançamento escolhido na busca: abre a edição quando o mês dele carregar
  const [editRequest, setEditRequest] = useState<{ monthKey: string; id: string; category: Category } | null>(null);
  const clearEditRequest = useCallback(() => setEditRequest(null), []);
  const openSearchHit = (hit: SearchHit) => {
    setIsSearchOpen(false);
    setCurrentView('home');
    setPanelCategory(hit.from ? 'received' : null);
    const open: Category[] = hit.from ? [] : [hit.category];
    if (hit.monthKey === monthKey) {
      setOpenSections(prev => [...prev, ...open.filter(c => !prev.includes(c))]);
    } else {
      changeMonth(monthKeyToDate(hit.monthKey), open);
    }
    setEditRequest({ monthKey: hit.monthKey, id: hit.id, category: hit.category });
  };
  const [including, setIncluding] = useState<{ purchase: DetectedPurchase; link?: InvoiceLink } | null>(null);
  const [linking, setLinking] = useState<DetectedPurchase | null>(null);
  /** Compra e grupo na tela que confirma a soma */
  const [grouping, setGrouping] = useState<{ purchase: DetectedPurchase; group: Transaction } | null>(null);
  // Aviso sendo resolvido ('all' = vários de uma vez). Um por vez: dois lançamentos juntos disputariam o mesmo mês
  const [resolving, setResolving] = useState<string | null>(null);
  const isResolving = useRef(false);
  // Escolha que vale só para o aviso: o banco não identificou o cartão, ou não deu para guardar na conta
  const [chosenCards, setChosenCards] = useState<Record<string, string>>({});
  const detectedMatches = useDetectedMatches(detected.items, isDetectedOpen && !including);
  const [cardByLast4, setCardByLast4] = useLocalStorageState<Record<string, string>>(CARD_BY_LAST4_KEY, {});

  // Dados da versão antiga, salvos só neste navegador (lidos, nunca apagados)
  const browserData = useMemo(readBrowserData, []);
  const showMigrationBanner = !!browserData && !migratedAt && !hideMigrationBanner;

  useEffect(() => {
    setSalaryDraft(month?.salary ? String(month.salary) : '');
  }, [month?.monthKey, month?.salary]);

  useEffect(() => {
    setPreviousBalanceDraft(month ? String(month.carryOverBalance) : '');
  }, [month?.monthKey, month?.carryOverBalance]);

  // Pede o salário ao abrir um mês que ainda não tem (exceto enquanto há dados do navegador para migrar)
  const loadedMonthKey = month?.monthKey;
  useEffect(() => {
    if (!month || loadedMonthKey !== monthKey || month.salary !== 0 || showMigrationBanner) return;
    // Delay slightly to allow the view to transition
    const timer = setTimeout(() => setIsSalaryModalOpen(true), 500);
    return () => clearTimeout(timer);
  }, [loadedMonthKey]);

  // O convite da biometria espera o mês abrir e a janela do salário fechar: uma janela por vez
  useEffect(() => {
    if (!loadedMonthKey) return;
    const timer = setTimeout(() => setIsInviteReady(true), 1000);
    return () => clearTimeout(timer);
  }, [loadedMonthKey]);

  // O porquinho comenta o que mudou no mês; se o card dele não está à vista, ele espia por trás da barra
  const [showPig, setShowPig] = useLocalStorageState(PIG_KEY, true);
  const [pig, setPig] = useState<{ event: PigEvent; isPeeking: boolean } | null>(null);
  const [confettiAt, setConfettiAt] = useState<number | null>(null);
  const availableOf = (m: MonthView) => Math.max(0, m.totals.balance - m.targetReserve);
  const pigReact = (event: PigEvent, before: MonthView | null, after: MonthView) => {
    if (!showPig) return;
    // Espera a janela do lançamento sair da frente
    setTimeout(() => {
      const card = document.getElementById('porquinho')?.getBoundingClientRect();
      setPig({ event: { ...event, at: Date.now() }, isPeeking: !card || card.top < 60 || card.bottom > window.innerHeight - 110 });
      if (before && availableOf(before) < AVAILABLE_HIGH && availableOf(after) >= AVAILABLE_HIGH) setConfettiAt(Date.now());
    }, 350);
  };
  /** Gasto grande: a sua parte passa de 10% do que entrou no mês */
  const isBigSpend = (m: MonthView, category: Category, value: number) =>
    m.totals.income > 0 && (category === 'shared' ? value * m.sharedPercent / 100 : value) >= m.totals.income * 0.1;

  const addTransaction = async (category: Category, draft: TransactionDraft) => {
    const key = monthKey;
    const knownIds = month?.monthKey === key ? new Set(month.transactions.map(t => t.id)) : null;
    const updated = await data.addTransaction(key, category, draft);
    if (!updated) return false;
    const added = knownIds ? updated.transactions.find(t => !knownIds.has(t.id)) : undefined;
    if (added) setSavedTransaction({ id: added.id });
    // O painel do computador acompanha, para o lançamento não parecer que sumiu
    setPanelCategory(shown => shown && category);
    pigReact(category === 'income' ? earnEvent() : spendEvent(tags.find(t => t.id === draft.tagId)?.name, isBigSpend(updated, category, draft.value)), month, updated);
    toast.success(category === 'income' ? 'Entrada adicionada!' : 'Gasto adicionado!', {
      description: details(draft.description, money(draft.value), cardNameOf(draft.cardId), format(currentMonth, 'MMMM', { locale: ptBR })),
      action: added && { label: 'Desfazer', onClick: () => void data.removeTransaction(key, added.id) },
    });
    return true;
  };

  const updateTransaction = async (id: string, draft: TransactionDraft, category?: Category) => {
    const previous = month?.transactions.find(t => t.id === id);
    if (!previous) return false;
    // Guarda o mês: o "Desfazer" vale para ele mesmo se o usuário já tiver navegado
    const key = monthKey;
    const { id: _id, category: previousCategory, ...previousDraft } = previous;
    const moved = !!category && category !== previousCategory;
    const updated = await data.updateTransaction(key, id, draft, category);
    if (!updated) return false;
    // A lista de destino abre, para o lançamento não parecer que sumiu
    if (moved) {
      setOpenSections(prev => (prev.includes(category) ? prev : [...prev, category]));
      setPanelCategory(shown => shown && category);
    }
    setSavedTransaction({ id });
    const difference = (draft.value - previous.value) * (previousCategory === 'income' ? -1 : 1);
    if (!moved && difference !== 0) pigReact(changeEvent(difference), month, updated);
    toast.info(moved ? `Movido para ${CATEGORIES[category].label}` : 'Registro atualizado!', {
      description: details(draft.description, previous.value !== draft.value ? `${money(previous.value)} → ${money(draft.value)}` : money(draft.value)),
      action: { label: 'Desfazer', onClick: () => void data.updateTransaction(key, id, previousDraft, previousCategory).then(undone => undone && setSavedTransaction({ id })) },
    });
    return true;
  };

  const removeTransaction = async (id: string) => {
    const removed = month?.transactions.find(t => t.id === id);
    if (!removed) return;
    // Guarda o mês: o "Desfazer" vale para ele mesmo se o usuário já tiver navegado
    const key = monthKey;
    const updated = await data.removeTransaction(key, id);
    if (!updated) return;

    const { id: _id, category, ...draft } = removed;
    if (category !== 'income') pigReact(reliefEvent(), month, updated);
    removedToast('Registro removido', {
      description: details(removed.description, money(removed.value)),
      action: { label: 'Desfazer', onClick: () => void data.addTransaction(key, category, draft) },
    });
  };

  const saveSalary = async (salary: number, previousBalance?: number) => {
    const updated = await data.updateMonth(monthKey, { salary, previousBalance });
    if (updated) toast.info('Salário atualizado!');
    return !!updated;
  };

  const savePreviousBalance = async (previousBalance: number) => {
    const updated = await data.updateMonth(monthKey, { previousBalance });
    if (updated) toast.info('Saldo anterior atualizado!');
    return !!updated;
  };

  const addTag = async (name: string) => {
    const created = await data.addTag(name);
    if (created) toast.success(`Tag "${created.name}" criada!`);
    return created;
  };

  const renameTag = async (id: string, name: string) => {
    const renamed = await data.renameTag(id, name);
    if (renamed) toast.info('Tag renomeada!');
    return !!renamed;
  };

  const removeTag = async (id: string) => {
    const tag = tags.find(t => t.id === id);
    if (!tag || !await data.removeTag(id)) return;
    removedToast(`Tag "${tag.name}" excluída`, {
      description: 'Os lançamentos que já a usam continuam com ela.',
      action: { label: 'Desfazer', onClick: () => void data.restoreTag(id) },
    });
  };

  const addCard = async (card: Omit<CreditCard, 'id'>) => {
    const created = await data.addCard(card);
    if (created) toast.success('Cartão cadastrado!');
    return !!created;
  };

  const updateCard = async (id: string, card: Omit<CreditCard, 'id'>) => {
    const updated = await data.updateCard(id, card);
    if (updated) toast.info('Cartão atualizado!');
    return !!updated;
  };

  // Avisos respeitam o modo de ocultar valores
  const money = (value: number) => (hideValues ? 'R$ ••••' : formatCurrency(value));
  const cardNameOf = (id?: string) => cards.find(c => c.id === id)?.name;

  // Toque na notificação de compra: com o app aberto chega uma mensagem do service worker; fechado, vem na URL
  useEffect(() => {
    const open = () => {
      setIsDetectedOpen(true);
      void detected.refresh();
    };
    const url = new URL(window.location.href);
    if (url.searchParams.has('compras')) {
      url.searchParams.delete('compras');
      window.history.replaceState(null, '', url);
      open();
    }
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'abrir-compras') open();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  // Seção escondida some da tela e para de contar no saldo a partir do mês exibido
  const visibleCategories = sectionOrder.filter(c => !month?.hiddenCategories.includes(c));

  // Leva para a conta o que este aparelho já tinha aprendido. O que a conta já sabe vale mais; o que falhar fica para a próxima
  const isMovingCards = useRef(false);
  useEffect(() => {
    const pending = Object.entries<string>(cardByLast4).filter(([, id]) => cards.some(c => c.id === id));
    if (pending.length === 0 || isMovingCards.current) return;
    isMovingCards.current = true;
    void (async () => {
      const moved: string[] = [];
      for (const [last4, id] of pending) {
        if (cardOfIdentifier(cards, last4) || await data.identifyCard(id, last4, true)) moved.push(last4);
      }
      setCardByLast4(prev => Object.fromEntries(Object.entries<string>(prev).filter(([last4]) => !moved.includes(last4))));
    })();
  }, [cards, cardByLast4]);

  // O banco identifica o cartão pelo final ou pelo nome; sem nenhum dos dois, o usuário escolhe a cada compra
  const cardOfDetected = (purchase: DetectedPurchase) =>
    cardOfIdentifier(cards, identifierOf(purchase))
      ?? cards.find(c => c.id === (chosenCards[purchase.id] ?? cardByLast4[purchase.cardLast4]));

  const chooseDetectedCard = async (purchase: DetectedPurchase, card: CreditCard) => {
    setChosenCards(prev => ({ ...prev, [purchase.id]: card.id }));
    const identifier = identifierOf(purchase);
    // Se não der para guardar, o erro aparece e a escolha ainda vale para esta compra
    if (identifier && !await data.identifyCard(card.id, identifier)) return;
    toast.success(`Cartão escolhido: ${card.name}`, {
      description: !identifier ? 'Agora é só incluir.' : purchase.cardLast4 ? `O app vai lembrar do final ${identifier}.` : `O app vai lembrar de “${identifier}”.`,
    });
  };

  const openDetected = () => {
    setIsDetectedOpen(true);
    void detected.refresh();
  };

  /** `separate` = fora do grupo que o vínculo aponta: não repete o nome dele */
  const startInclude = async (purchase: DetectedPurchase, separate = false) => {
    // Vínculos salvos na conciliação sugerem nome, categoria e tag para a mesma loja
    let link: InvoiceLink | undefined;
    try {
      const links = await api.getInvoiceLinks();
      link = links.find(l => !l.ignore && !!l.appName && merchantKey(l.description) === merchantKey(purchase.store));
    } catch {
      // Sem vínculo: segue com o nome da loja
    }
    setIncluding({ purchase, link: separate && link ? { ...link, appName: undefined } : link });
  };

  /** Ignora novos toques até terminar e, no fim, compara de novo os avisos com os lançamentos */
  const resolve = async (id: string, action: () => Promise<void>) => {
    if (isResolving.current) return;
    isResolving.current = true;
    setResolving(id);
    try {
      await action();
    } finally {
      isResolving.current = false;
      setResolving(null);
      detectedMatches.reload();
    }
  };

  /** Lança a compra e encerra o aviso. Devolve o que o Desfazer precisa, ou null se falhou (já avisado) */
  const includePlanned = async (purchase: DetectedPurchase, plan: IncludePlan) => {
    const key = purchase.date.slice(0, 7);
    let knownIds: Set<string>;
    try {
      knownIds = new Set((await api.getMonth(key)).transactions.map(t => t.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível incluir a compra.');
      return null;
    }
    const updated = await data.addTransaction(key, plan.category, { ...plan.draft, place: purchase.place });
    if (!updated) return null;
    const transactionId = updated.transactions.find(t => !knownIds.has(t.id))?.id;
    if (await detected.setStatus(purchase.id, 'included')) return { purchase, transactionId };
    // O aviso continuou pendente: sem tirar o lançamento, a próxima tentativa o duplicaria
    if (transactionId) await data.removeTransaction(key, transactionId);
    return null;
  };

  /** Lê o grupo como está agora: numa fila, a compra anterior pode ter acabado de entrar nele */
  const readGroup = async (key: string, id: string) => {
    try {
      const group = (await api.getMonth(key)).transactions.find(t => t.id === id);
      if (group && isGroup(group)) return group;
      toast.error('Esse grupo não existe mais neste mês.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível abrir o grupo.');
    }
    return null;
  };

  /** Tira do grupo o item que a compra virou. false = não deu (já avisado) */
  const removeFromGroup = async (key: string, { id, item }: NonNullable<ResolvedPurchase['grouped']>) => {
    const group = await readGroup(key, id);
    if (!group) return false;
    const draft = draftWithoutItem(group, item);
    if (draft) return !!await data.updateTransaction(key, id, draft);
    toast.error(`Não foi possível desfazer: “${group.description}” mudou depois.`, { description: 'Ajuste os itens direto no grupo.' });
    return false;
  };

  /** Soma a compra no grupo e encerra o aviso. Devolve o que o Desfazer precisa e como o grupo ficou, ou null se falhou (já avisado) */
  const sumInGroup = async (purchase: DetectedPurchase, groupId: string) => {
    const key = purchase.date.slice(0, 7);
    const group = await readGroup(key, groupId);
    if (!group) return null;
    const grouped = { id: groupId, item: itemFor(purchase, group, cardOfDetected(purchase)?.id) };
    const updated = await data.updateTransaction(key, groupId, draftWithItem(group, grouped.item));
    if (!updated) return null;
    const done: ResolvedPurchase = { purchase, grouped };
    if (await detected.setStatus(purchase.id, 'included')) return { done, group: updated.transactions.find(t => t.id === groupId) ?? group };
    // O aviso continuou pendente: sem tirar o item, a próxima tentativa o duplicaria
    await removeFromGroup(key, grouped);
    return null;
  };

  /** Volta o aviso para pendente com o local que ele tinha (a API o apaga quando o aviso é tratado) */
  const reopenDetected = async ({ id, place }: DetectedPurchase) => {
    if (await detected.setStatus(id, 'pending') && place) await detected.setPlace(id, place);
  };

  /** Desfaz o "Lembrar esta loja": volta o vínculo de antes ou apaga o que foi criado */
  const restoreLink = async ({ saved, before }: NonNullable<ResolvedPurchase['linked']>) => {
    try {
      if (before) await api.saveInvoiceLink(before);
      else if (saved.id) await api.deleteInvoiceLink(saved.id);
    } catch {
      toast.warning('A compra voltou, mas a loja continua vinculada ao grupo.');
    }
  };

  const undoDetected = (done: ResolvedPurchase[]) => resolve('all', async () => {
    for (const { purchase, transactionId, placedOn, grouped, linked } of done) {
      const key = purchase.date.slice(0, 7);
      if (transactionId && !await data.removeTransaction(key, transactionId)) continue;
      if (placedOn && !await data.updateTransaction(key, placedOn.id, { ...draftWithValue(placedOn, placedOn.value), place: null })) continue;
      if (grouped && !await removeFromGroup(key, grouped)) continue;
      if (linked) await restoreLink(linked);
      await reopenDetected(purchase);
    }
  });

  /** Lançamento já existe com o mesmo valor: ganha o local do aviso, se não tiver um, e o aviso é encerrado. null = falhou */
  const confirmPurchase = async (purchase: DetectedPurchase, match?: DetectedMatch): Promise<ResolvedPurchase | null> => {
    const placedOn = purchase.place && match && match.kind !== 'none' && !match.transaction.place ? match.transaction : undefined;
    if (placedOn && !await data.updateTransaction(purchase.date.slice(0, 7), placedOn.id, { ...draftWithValue(placedOn, placedOn.value), place: purchase.place })) return null;
    return await detected.setStatus(purchase.id, 'included') ? { purchase, placedOn } : null;
  };

  const removeDetectedPlace = async (purchase: DetectedPurchase) => {
    const { place } = purchase;
    if (!place || !await detected.setPlace(purchase.id, null)) return;
    removedToast('Local removido', {
      description: friendlyStore(purchase.store),
      action: { label: 'Desfazer', onClick: () => void detected.setPlace(purchase.id, place) },
    });
  };

  const removeTransactionPlace = async (transaction: Transaction) => {
    const { id, category: _category, place, ...draft } = transaction;
    // Guarda o mês: o "Desfazer" vale para ele mesmo se o usuário já tiver navegado
    const key = monthKey;
    if (!place || !await data.updateTransaction(key, id, { ...draft, place: null })) return;
    removedToast('Local removido', {
      description: transaction.description,
      action: { label: 'Desfazer', onClick: () => void data.updateTransaction(key, id, { ...draft, place }) },
    });
  };

  const quickInclude = (purchase: DetectedPurchase, plan: IncludePlan) => resolve(purchase.id, async () => {
    const done = await includePlanned(purchase, plan);
    if (!done) return;
    toast.success('Compra incluída!', {
      description: includedDetails(purchase, plan.draft),
      action: done.transactionId && { label: 'Desfazer', onClick: () => void undoDetected([done]) },
    });
  });

  /** Soma a compra no grupo; `remember` guarda a loja para as próximas já sugerirem o mesmo */
  const addToGroup = (purchase: DetectedPurchase, group: Transaction, remember = false) => resolve(purchase.id, async () => {
    const result = await sumInGroup(purchase, group.id);
    if (!result) return;
    const { done, group: updated } = result;
    setGrouping(null);
    setLinking(null);
    if (remember) {
      try {
        const before = detectedMatches.links.find(l => merchantKey(l.description) === merchantKey(purchase.store));
        const saved = await api.saveInvoiceLink({ description: purchase.store, appName: group.description, category: group.category, tagId: group.tagId });
        done.linked = { saved, before };
      } catch {
        toast.warning('A compra foi somada, mas não deu para lembrar a loja.');
      }
    }
    const count = updated.items?.length ?? 0;
    toast.success(`Somada em ${updated.description}!`, {
      description: details(`${count} ${count === 1 ? 'item' : 'itens'}`, money(updated.value)),
      action: { label: 'Desfazer', onClick: () => void undoDetected([done]) },
    });
  });

  /** Lançamento já existe com o mesmo valor: só marca o aviso como conferido */
  const confirmMatch = (purchase: DetectedPurchase, match: DetectedMatch) => resolve(purchase.id, async () => {
    const done = await confirmPurchase(purchase, match);
    if (!done) return;
    toast.success('Compra conferida!', {
      description: match.kind === 'none' ? purchase.store : match.linkName,
      action: { label: 'Desfazer', onClick: () => void undoDetected([done]) },
    });
  });

  /** Troca o valor do lançamento pelo cobrado pelo banco e encerra o aviso */
  const updateMatch = (purchase: DetectedPurchase, match: DetectedMatch) => resolve(purchase.id, async () => {
    if (match.kind !== 'different') return;
    const { transaction } = match;
    const setValue = (value: number, place?: string | null) =>
      data.updateTransaction(purchase.date.slice(0, 7), transaction.id, { ...draftWithValue(transaction, value), place });
    if (!await setValue(purchase.value, transaction.place ?? purchase.place)) return;
    if (!await detected.setStatus(purchase.id, 'included')) return;
    toast.info('Valor atualizado!', {
      description: details(match.linkName, `${money(transaction.value)} → ${money(purchase.value)}`),
      action: {
        label: 'Desfazer',
        onClick: () => void resolve(purchase.id, async () => {
          if (await setValue(transaction.value, transaction.place ?? null)) await reopenDetected(purchase);
        }),
      },
    });
  });

  /** Inclui as novas, soma as de grupo e confere as já lançadas, uma a uma; para no primeiro erro, e o que já foi feito fica */
  const resolveAll = (ready: DetectedPurchase[]) => resolve('all', async () => {
    const steps = ready
      .map(purchase => ({ purchase, plan: planOf(purchase), match: detectedMatches.matches[purchase.id] }))
      .filter(step => step.match?.kind === 'same' || step.match?.kind === 'group' || step.plan);
    const done: ResolvedPurchase[] = [];
    let included = 0;
    let summed = 0;
    for (const { purchase, plan, match } of steps) {
      if (match?.kind === 'group') {
        const result = await sumInGroup(purchase, match.transaction.id);
        if (!result) break;
        done.push(result.done);
        summed++;
      } else if (match?.kind !== 'same' && plan) {
        const result = await includePlanned(purchase, plan);
        if (!result) break;
        done.push(result);
        included++;
      } else {
        const result = await confirmPurchase(purchase, match);
        if (!result) break;
        done.push(result);
      }
    }
    if (done.length === 0) return;
    const checked = done.length - included - summed;
    toast.success(done.length === 1 ? '1 compra resolvida!' : `${done.length} compras resolvidas!`, {
      description: details(
        included > 0 && `${included} ${included === 1 ? 'incluída' : 'incluídas'}`,
        summed > 0 && `${summed} em ${summed === 1 ? 'grupo' : 'grupos'}`,
        checked > 0 && `${checked} ${checked === 1 ? 'conferida' : 'conferidas'}`,
      ),
      action: { label: 'Desfazer', onClick: () => void undoDetected(done) },
    });
  });

  /** Guarda o vínculo loja -> lançamento (o mesmo da conciliação); o aviso passa a mostrar Conferir/Atualizar valor */
  const linkTransaction = async (transaction: Transaction) => {
    if (!linking) return;
    try {
      await api.saveInvoiceLink({
        description: linking.store,
        appName: transaction.description,
        category: transaction.category,
        tagId: transaction.tagId,
      });
      detectedMatches.reload();
      toast.success('Vinculada!', { description: `${linking.store} → ${transaction.description}` });
      setLinking(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível vincular.');
    }
  };

  const discardDetected = async (purchase: DetectedPurchase) => {
    if (!await detected.setStatus(purchase.id, 'discarded')) return;
    removedToast('Compra ignorada', {
      description: details(purchase.store, money(purchase.value)),
      action: { label: 'Desfazer', onClick: () => void reopenDetected(purchase) },
    });
  };

  const includedDetails = (purchase: DetectedPurchase, draft: TransactionDraft) => {
    const tagName = tags.find(t => t.id === draft.tagId)?.name;
    const purchaseMonth = purchase.date.slice(0, 7);
    return details(
      draft.description,
      money(draft.value),
      cardNameOf(draft.cardId),
      tagName && `tag ${tagName}`,
      purchaseMonth !== monthKey && `em ${format(new Date(`${purchaseMonth}-01T12:00:00`), 'MMMM yyyy', { locale: ptBR })}`,
    );
  };

  /** Como a compra entraria com um toque; null = precisa do formulário */
  const planOf = (purchase: DetectedPurchase) => (detectedMatches.isLoaded(purchase)
    ? planInclude(purchase, {
      links: detectedMatches.links,
      tagHistory: detectedMatches.tagHistory,
      tags,
      cards,
      cardId: cardOfDetected(purchase)?.id,
      categories: visibleCategories,
    })
    : null);

  /** Lança a compra pelo formulário e só então marca o aviso como incluído */
  const includeDetected = async (category: Category, draft: TransactionDraft) => {
    if (!including) return false;
    const { purchase } = including;
    const purchaseMonth = purchase.date.slice(0, 7);
    const updated = await data.addTransaction(purchaseMonth, category, { ...draft, place: purchase.place });
    if (!updated) return false;
    toast.success('Compra incluída!', { description: includedDetails(purchase, draft) });
    const identifier = identifierOf(purchase);
    if (draft.cardId && identifier && cardOfIdentifier(cards, identifier)?.id !== draft.cardId) await data.identifyCard(draft.cardId, identifier, true);
    await detected.setStatus(purchase.id, 'included');
    return true;
  };

  const includeCategory: Category | null = (() => {
    const wanted = including?.link?.category ?? 'credit';
    return visibleCategories.includes(wanted) ? wanted : null;
  })();
  const includeCard = including ? cardOfDetected(including.purchase) : undefined;
  const includeInitial: Partial<TransactionDraft> | undefined = including
    ? {
      description: including.link?.appName ?? friendlyStore(including.purchase.store),
      value: including.purchase.value,
      date: including.purchase.date,
      cardId: includeCard?.id,
      tagId: including.link?.tagId,
    }
    : undefined;

  /** Arrastar só mexe nas visíveis; as escondidas mantêm a posição relativa no fim */
  const reorderVisible = (visible: Category[]) =>
    setSavedOrder([...visible, ...sectionOrder.filter(c => !visible.includes(c))]);

  /** Sobe/desce uma seção (alternativa ao arrasto, para teclado e leitor de tela) */
  const moveSection = (category: Category, direction: -1 | 1) => {
    const next = [...sectionOrder];
    const index = next.indexOf(category);
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSavedOrder(next);
  };
  const monthName = format(currentMonth, 'MMMM yyyy', { locale: ptBR });

  const changeSectionVisibility = async (category: Category, visible: boolean) => {
    const key = monthKey;
    const updated = visible ? await data.showCategory(key, category) : await data.hideCategory(key, category);
    if (!updated) return false;
    const label = CATEGORIES[category].label;
    if (visible) {
      toast.success(`"${label}" voltou a aparecer e a contar no saldo.`);
    } else {
      removedToast(`"${label}" escondida`, {
        description: `Não conta mais no saldo a partir de ${monthName}.`,
        action: { label: 'Desfazer', onClick: () => void data.showCategory(key, category) },
      });
    }
    return true;
  };

  const resetMonth = async () => {
    const key = monthKey;
    const updated = await data.resetMonth(key);
    if (!updated) return false;
    toast.success(`Dados de ${monthName} apagados.`, { description: 'O mês volta a ser gerado automaticamente a partir do mês anterior.' });
    return true;
  };

  const removeCard = async (id: string) => {
    const index = cards.findIndex(c => c.id === id);
    if (index === -1 || !await data.removeCard(id)) return;
    setOpenCardId('');
    removedToast('Cartão removido', {
      description: 'Os gastos já registrados não são afetados.',
      action: { label: 'Desfazer', onClick: () => void data.restoreCard(id, index) },
    });
  };

  const exportBackup = async () => {
    try {
      const backup = await api.exportBackup();
      downloadFile(JSON.stringify(backup, null, 2), `portal-de-gastos-backup-${format(new Date(), 'yyyy-MM-dd')}.json`);
      setLastBackupAt(new Date().toISOString());
      toast.success('Backup baixado!', { description: 'Guarde o arquivo em um lugar seguro (ex.: Google Drive).' });
    } catch (e) {
      toast.error('Não foi possível gerar o backup', { description: e instanceof Error ? e.message : undefined });
    }
  };

  const importData = async (state: AppState, replace: boolean): Promise<ImportOutcome> => {
    try {
      const result = await api.importBackup(state, replace);
      if (state === browserData) setMigratedAt(new Date().toISOString());
      setIsDataModalOpen(false);
      data.reload();
      const ignored = result.ignorados.length
        ? ` ${result.ignorados.length} registro(s) inválido(s) ignorado(s): ${result.ignorados.slice(0, 3).join('; ')}${result.ignorados.length > 3 ? '…' : ''}`
        : '';
      toast.success('Dados importados!', {
        className: 'toast-no-timer',
        description: `${result.meses} mês(es), ${result.lancamentos} lançamento(s) e ${result.cartoes} cartão(ões).${ignored}`,
        duration: ignored ? 15000 : 5000,
      });
      return 'ok';
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) return 'conflict';
      toast.error('Não foi possível importar', { description: e instanceof Error ? e.message : undefined });
      return 'error';
    }
  };

  const toggleSection = (category: Category) =>
    setOpenSections(prev => prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]);

  const startArranging = () => {
    setOpenSections([]);
    setIsArranging(true);
  };
  // Sai do modo de organizar com Esc ou tocando fora dos cards (rolar a página não conta)
  useEffect(() => {
    if (!isArranging) return;
    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = !(e.target as Element | null)?.closest?.('[data-sortable]');
    };
    const onClick = () => { if (pressedOutside) setIsArranging(false); };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsArranging(false); };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isArranging]);

  const isShowingOtherMonth = !!month && month.monthKey !== monthKey;
  const isTodayMonth = month?.monthKey === format(new Date(), 'yyyy-MM');

  // Gesto horizontal na aba Início troca de mês. Só reforço: os botões de seta continuam sendo o caminho principal.
  const handleSwipeStart = (event: Event) => {
    swipeStartedOnControl.current = !!(event.target as Element | null)?.closest?.(SWIPE_IGNORE_SELECTOR);
  };
  const handleSwipeEnd = (_: Event, { offset, velocity }: PanInfo) => {
    if (swipeStartedOnControl.current || isArranging || currentView !== 'home') return;
    // Só gesto predominantemente horizontal; o scroll vertical da página não é afetado
    if (Math.abs(offset.x) <= Math.abs(offset.y) * 1.5) return;
    const passouDistancia = Math.abs(offset.x) > SWIPE_DISTANCE;
    const passouVelocidade = Math.abs(velocity.x) > SWIPE_SPEED && Math.abs(offset.x) > 40;
    if (!passouDistancia && !passouVelocidade) return;
    changeMonth(offset.x < 0 ? addMonths(currentMonth, 1) : subMonths(currentMonth, 1));
    dismissSwipeHint();
  };

  const renderMain = () => {
    if (data.loadError && (!month || isShowingOtherMonth)) {
      return (
        <div role="alert" className="bg-surface border border-line rounded-3xl p-10 flex flex-col items-center text-center">
          <div className="w-14 h-14 bg-bad/10 rounded-2xl flex items-center justify-center mb-4">
            <CloudOff className="w-6 h-6 text-bad" aria-hidden="true" />
          </div>
          <h2 className="font-bold font-display text-lg">Não foi possível carregar seus dados</h2>
          <p className="text-sm text-muted mt-1 max-w-md">{data.loadError}</p>
          <button
            type="button"
            onClick={data.reload}
            className="mt-6 bg-accent-solid hover:bg-accent-solid-hover text-on-accent font-bold px-6 py-2.5 rounded-xl transition-colors"
          >
            Tentar novamente
          </button>
        </div>
      );
    }

    if (!month) {
      return (
        <div role="status" className="flex flex-col items-center justify-center py-24 text-muted gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-accent" aria-hidden="true" />
          <p className="text-sm">Carregando seus dados…</p>
        </div>
      );
    }

    const reconcileView = (
      <ReconcileView
        state={reconciliation}
        cards={cards}
        startCardId={openCardId || undefined}
        monthKey={monthKey}
        monthLabel={format(currentMonth, 'MMMM yyyy', { locale: ptBR })}
        month={month}
        tags={tags}
        onCreateTag={addTag}
        onAdd={(category, draft) => data.addTransaction(monthKey, category, draft)}
        onUpdate={async (id, draft) => !!await data.updateTransaction(monthKey, id, draft)}
        onRemove={async id => !!await data.removeTransaction(monthKey, id)}
      />
    );
    const reconcileBack = <BackButton label={(openCardId && openCard?.name) || 'Cartões'} onClick={() => goTo('cards')} />;
    // No computador, o envio da fatura fica ao lado da lista; o resultado usa a tela toda
    const isReconcileBeside = isWide && currentView === 'reconcile' && !reconciliation.invoices && cards.length > 0;

    if (currentView === 'cards' || isReconcileBeside) {
      const shownMonth = monthKeyToDate(month.monthKey);
      const counted = month.transactions.filter(t => !month.hiddenCategories.includes(t.category));
      return (
        <CardsView
          cards={cards}
          usage={month.cardUsage}
          monthName={format(shownMonth, 'MMMM', { locale: ptBR })}
          // Conferência aberta pela lista: nenhum cartão em destaque, porque vale para todos
          open={isReconcileBeside && !openCardId ? undefined : openCard}
          onOpen={showCard}
          onBack={() => showCard('')}
          onReconcile={cardId => openReconcile(cardId)}
          onReconcileAll={isReconcileBeside ? undefined : () => openReconcile('')}
          onResumeReconcile={reconciliation.drafts.length > 0 && !isReconcileBeside ? () => goTo('reconcile') : undefined}
          onNew={canManage ? () => setCardForm({}) : undefined}
          onEdit={canManage ? card => setCardForm({ card }) : undefined}
          isWide={isWide}
          panel={isReconcileBeside ? <div className="space-y-2">{reconcileBack}{reconcileView}</div> : undefined}
        >
          {openCard && (
            <div key={month.monthKey} className={monthSlide}>
              <DayList
                transactions={counted.filter(t => valueOnCard(t, openCard.id) > 0)}
                cardId={openCard.id}
                monthKey={month.monthKey}
                cards={cards}
                tags={tags}
                categories={visibleCategories}
                sharedPercent={month.sharedPercent}
                onCreateTag={addTag}
                onUpdate={updateTransaction}
                onAdd={addTransaction}
                onRemove={removeTransaction}
                onRemovePlace={t => void removeTransactionPlace(t)}
                saved={savedTransaction}
              />
            </div>
          )}
        </CardsView>
      );
    }

    if (currentView === 'reconcile') {
      return (
        <>
          <div className="max-w-5xl mx-auto -mb-4">{reconcileBack}</div>
          {reconcileView}
        </>
      );
    }

    if (currentView === 'dashboard') {
      return (
        <Suspense fallback={
          <div className="bg-surface border border-line rounded-3xl p-10 text-center text-sm text-muted" role="status">
            Carregando gráficos…
          </div>
        }>
          <DashboardView month={month} tags={tags} hideValues={hideValues} />
        </Suspense>
      );
    }

    // Esconde o valor até o campo ganhar foco (clicar nele revela para editar)
    const maskSalary = hideValues && !isSalaryFocused;
    const salaryField = (
      <div className="px-4 py-3 border-b border-line">
        <label htmlFor="month-salary" className="block text-xs text-muted mb-1">Salário do mês</label>
        <div className="relative">
          <CurrencyInput
            id="month-salary"
            className={cn(
              "w-full bg-canvas border border-edge rounded-xl px-4 py-2 text-ok font-bold focus:outline-none focus:border-ok/50",
              maskSalary && "text-transparent caret-transparent select-none",
            )}
            value={salaryDraft}
            onChange={setSalaryDraft}
            onFocus={() => setIsSalaryFocused(true)}
            onBlur={() => {
              setIsSalaryFocused(false);
              const value = salaryDraft ? parseAmount(salaryDraft) : 0;
              if (isNaN(value) || value < 0) {
                toast.error('Informe um salário válido.');
                setSalaryDraft(month.salary ? String(month.salary) : '');
              } else if (value !== month.salary) {
                void saveSalary(value);
              }
            }}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="R$ 0,00"
          />
          {maskSalary && (
            <span className="absolute inset-0 flex items-center px-4 font-bold text-ok pointer-events-none">
              ••••••
            </span>
          )}
        </div>
      </div>
    );

    // Mesma máscara de "esconder valores", agora para o saldo anterior
    const maskPreviousBalance = hideValues && !isPreviousBalanceFocused;
    const previousBalanceField = (
      <div className="px-4 py-3 border-b border-line">
        <label htmlFor="month-previous-balance" className="block text-xs text-muted mb-1">
          Quanto sobrou na conta no mês anterior
          {month.carryOverBalanceInformed
            ? <span className="text-muted"> (informado por você)</span>
            : <span className="text-muted"> (estimado pelo app)</span>}
        </label>
        <div className="relative">
          <CurrencyInput
            id="month-previous-balance"
            className={cn(
              "w-full bg-canvas border border-edge rounded-xl px-4 py-2 text-ok font-bold focus:outline-none focus:border-ok/50",
              maskPreviousBalance && "text-transparent caret-transparent select-none",
            )}
            value={previousBalanceDraft}
            onChange={setPreviousBalanceDraft}
            onFocus={() => setIsPreviousBalanceFocused(true)}
            onBlur={() => {
              setIsPreviousBalanceFocused(false);
              const value = previousBalanceDraft ? parseAmount(previousBalanceDraft) : NaN;
              if (isNaN(value)) {
                toast.error('Informe um valor válido para o saldo anterior.');
                setPreviousBalanceDraft(String(month.carryOverBalance));
              } else if (value !== month.carryOverBalance) {
                void savePreviousBalance(value);
              }
            }}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="R$ 0,00"
          />
          {maskPreviousBalance && (
            <span className="absolute inset-0 flex items-center px-4 font-bold text-ok pointer-events-none">
              ••••••
            </span>
          )}
        </div>
      </div>
    );

    // Total, texto de apoio e conteúdo extra de cada seção
    const sectionDetails = (category: Category): { total: number; meta?: string; summary?: ReactNode } => {
      if (category === 'income') {
        return {
          // Salário + entradas extras (a receita total inclui também o saldo anterior)
          total: month.totals.income - month.carryOverBalance,
          meta: `salário ${formatCurrency(month.salary)}`,
          summary: <>{salaryField}{previousBalanceField}</>,
        };
      }
      if (category === 'shared') {
        return {
          // Em destaque, como nas outras seções, o que conta no saldo
          total: month.totals.sharedMine,
          meta: month.totals.shared > 0 ? `total ${formatCurrency(month.totals.shared)}` : undefined,
          summary: (
            <SharedSummary
              total={month.totals.shared}
              mine={month.totals.sharedMine}
              percent={month.sharedPercent}
              otherName={month.sharedWith}
              onChangePercent={async sharedPercent => {
                const key = monthKey;
                const previous = month.sharedPercent;
                const updated = await data.updateMonth(key, { sharedPercent });
                if (updated) {
                  toast.info('Divisão dos compartilhados atualizada!', {
                    description: `Sua parte: ${previous}% → ${sharedPercent}%`,
                    action: { label: 'Desfazer', onClick: () => void data.updateMonth(key, { sharedPercent: previous }) },
                  });
                }
                return !!updated;
              }}
            />
          ),
        };
      }
      return { total: month.totals[category] };
    };

    const balance = (
      <BalanceSummary
        totals={month.totals}
        carryOverBalance={month.carryOverBalance}
        carryOverBalanceInformed={month.carryOverBalanceInformed}
        targetReserve={month.targetReserve}
        onChangeReserve={async targetReserve => {
          if (await data.updateMonth(monthKey, { targetReserve })) toast.info('Reserva atualizada!');
        }}
        onChangeCarryOverBalance={savePreviousBalance}
        hideValues={hideValues}
        onToggleHideValues={() => setHideValues(v => !v)}
        showPig={showPig}
        pigEvent={pig && !pig.isPeeking ? pig.event : null}
        // Só faz sentido no mês de hoje e com o salário informado
        onAskPurchase={isTodayMonth && month.salary > 0 ? () => setIsBuyOpen(true) : undefined}
      />
    );
    const note = (
      <MonthNote
        monthKey={monthKey}
        monthName={format(currentMonth, 'MMMM', { locale: ptBR })}
        note={month.note}
        onSave={async (note, quiet) => {
          const key = monthKey;
          const previous = month.note;
          const updated = await data.updateMonth(key, { note });
          if (!updated) return false;
          if (note) {
            if (!quiet) toast.success('Anotação salva.');
          } else {
            removedToast('Anotação removida', {
              action: previous && { label: 'Desfazer', onClick: () => void data.updateMonth(key, { note: previous }) },
            });
          }
          return true;
        }}
      />
    );
    const dayList = (
      <DayList
        transactions={month.transactions}
        monthKey={month.monthKey}
        cards={cards}
        tags={tags}
        categories={visibleCategories}
        sharedPercent={month.sharedPercent}
        received={month.received}
        onCreateTag={addTag}
        onUpdate={updateTransaction}
        onAdd={addTransaction}
        onRemove={removeTransaction}
        onRemovePlace={t => void removeTransactionPlace(t)}
        saved={savedTransaction}
        editRequestId={editRequest?.monthKey === month.monthKey ? editRequest.id : undefined}
        onEditRequestHandled={clearEditRequest}
      />
    );
    const received = month.received;
    const receivedSection = (isPanel = false) => received && (
      <ReceivedSection
        received={received}
        isPanel={isPanel}
        showId={editRequest?.monthKey === month.monthKey ? editRequest.id : undefined}
        onShown={clearEditRequest}
      />
    );
    const noSections = (
      <div className="card-elevated bg-surface border border-line rounded-2xl p-8 text-center">
        <p className="text-sm text-soft">Todas as seções estão escondidas neste mês.</p>
        <button
          type="button"
          onClick={() => setIsSectionsModalOpen(true)}
          className="mt-4 bg-accent-solid hover:bg-accent-solid-hover text-on-accent text-sm font-bold px-4 py-2.5 rounded-xl transition-colors active:scale-95"
        >
          Escolher seções
        </button>
      </div>
    );
    const renderSection = (category: Category, isPanel = false) => (
      <Section
        category={category}
        items={month.transactions.filter(t => t.category === category)}
        monthKey={month.monthKey}
        cards={cards}
        tags={tags}
        onCreateTag={addTag}
        {...sectionDetails(category)}
        isOpen={openSections.includes(category)}
        isPanel={isPanel}
        onToggle={() => toggleSection(category)}
        onAddClick={() => setNewTransaction({ category })}
        onUpdate={updateTransaction}
        onRemove={removeTransaction}
        onRemovePlace={t => void removeTransactionPlace(t)}
        onAdd={addTransaction}
        categories={visibleCategories}
        sharedPercent={month.sharedPercent}
        saved={savedTransaction}
        editRequestId={editRequest?.monthKey === month.monthKey && editRequest.category === category ? editRequest.id : undefined}
        onEditRequestHandled={clearEditRequest}
      />
    );
    const arrangeButton = isArranging ? (
      <button
        type="button"
        onClick={() => setIsArranging(false)}
        className="min-h-[44px] px-4 rounded-xl text-sm font-bold bg-accent-solid hover:bg-accent-solid-hover text-on-accent transition-colors"
      >
        Concluído
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setIsSectionsModalOpen(true)}
        className="flex items-center gap-2 min-h-[44px] px-3 max-[379px]:px-2 rounded-xl text-sm text-muted hover:text-ink hover:bg-raised transition-colors"
      >
        <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
        <span className="max-[379px]:sr-only">Personalizar</span>
      </button>
    );

    if (isWide) {
      const showReceived = panelCategory === 'received' && !!received;
      const receivedButton = received && (
        <CategoryButton
          label={`Dividido com ${received.name}`}
          meta={`total ${formatCurrency(received.total)}`}
          icon={Handshake}
          tileClass={CATEGORIES.shared.tileClass}
          total={received.mine}
          isSelected={showReceived}
          onSelect={() => setPanelCategory('received')}
        />
      );
      const panel = panelCategory && panelCategory !== 'received' && visibleCategories.includes(panelCategory) ? panelCategory : null;
      return (
        <div className="space-y-6">
          {balance}
          <div className="grid grid-cols-[288px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
            <div className="space-y-2 sticky top-24">
              <div className="flex items-center justify-between pl-1">
                <h2 className="text-sm font-bold text-soft font-display" aria-live="polite">{isArranging ? 'Arraste para organizar' : 'Lançamentos'}</h2>
                {arrangeButton}
              </div>
              {visibleCategories.length > 0 && (
                <CategoryButton
                  label="Todos por dia"
                  meta={`${month.transactions.filter(t => visibleCategories.includes(t.category)).length + (received?.transactions.length ?? 0)} registros`}
                  icon={CalendarDays}
                  tileClass="bg-accent/15 text-accent"
                  total={month.totals.expenses}
                  isSelected={!panel && !showReceived}
                  onSelect={() => setPanelCategory(null)}
                />
              )}
              <Reorder.Group as="div" axis="y" values={visibleCategories} onReorder={reorderVisible} className="space-y-2">
                {visibleCategories.map((category, index) => {
                  const { label, icon, tileClass } = CATEGORIES[category];
                  const count = month.transactions.filter(t => t.category === category).length;
                  const { total, meta } = sectionDetails(category);
                  return (
                    <div key={category}>
                      <SortableItem value={category} index={index} arranging={isArranging} onHold={startArranging} canDragOnHold>
                        <CategoryButton
                          label={label}
                          meta={meta ?? (count === 0 ? 'nenhum registro' : `${count} ${count === 1 ? 'registro' : 'registros'}`)}
                          icon={icon}
                          tileClass={tileClass}
                          total={total}
                          isIncome={category === 'income'}
                          isSelected={panel === category}
                          onSelect={() => setPanelCategory(category)}
                        />
                      </SortableItem>
                      {category === 'shared' && receivedButton && <div className="mt-2">{receivedButton}</div>}
                    </div>
                  );
                })}
              </Reorder.Group>
              {!visibleCategories.includes('shared') && receivedButton}
              {note}
            </div>
            <div key={month.monthKey} className={cn("min-w-0", !editRequest && monthSlide)}>
              {visibleCategories.length === 0 && !showReceived ? noSections : <div key={showReceived ? 'received' : panel ?? 'todos'} className="step-in">{showReceived ? receivedSection(true) : panel ? renderSection(panel, true) : dayList}</div>}
            </div>
          </div>
        </div>
      );
    }

    // Celular: uma coluna (saldo, anotação, lançamentos). Desktop: saldo e anotação fixos à esquerda, lançamentos à direita
    return (
      <div className="md:grid md:grid-cols-12 md:gap-6 md:items-start space-y-5 md:space-y-0">
        <div className="space-y-5 md:col-span-5 md:sticky md:top-24 md:self-start">
          {balance}
          {note}
        </div>

        <div className="space-y-3 md:col-span-7">
          <div className="flex items-center gap-2">
            <h2 className={cn("text-sm font-bold text-soft font-display mr-auto", !isArranging && "sr-only")} aria-live="polite">{isArranging ? 'Arraste para organizar' : 'Lançamentos'}</h2>
            {!isArranging && (
              <div role="group" aria-label="Mostrar lançamentos" className="mr-auto grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-line">
                {[{ byDay: false, label: 'Por categoria' }, { byDay: true, label: 'Por dia' }].map(({ byDay, label }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setListByDay(byDay)}
                    aria-pressed={listByDay === byDay}
                    className={cn(
                      "min-h-[40px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      listByDay === byDay ? "bg-raised text-ink shadow-sm" : "text-muted hover:text-ink",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {arrangeButton}
          </div>

          {visibleCategories.length === 0 && noSections}

          {/* Vindo da lupa, a janela do lançamento abre por cima: sem deslizar, para ela não ir junto */}
          <div key={month.monthKey} className={editRequest ? undefined : monthSlide}>
          {listByDay && visibleCategories.length > 0 ? (
            <div className="step-in">{dayList}</div>
          ) : (
          <Reorder.Group as="div" axis="y" values={visibleCategories} onReorder={reorderVisible} className="space-y-3">
          {visibleCategories.map((category, index) => (
            // Outro mês, seção nova: grupos abertos e busca digitada não passam de um mês para o outro
            <div key={`${month.monthKey}-${category}`}>
            <SortableItem value={category} index={index} arranging={isArranging} onHold={startArranging} canDragOnHold={openSections.length === 0}>
              {renderSection(category)}
            </SortableItem>
            {category === 'shared' && received && !isArranging && <div className="mt-3 step-in">{receivedSection()}</div>}
            </div>
          ))}
          {received && !isArranging && !visibleCategories.includes('shared') && <div className="step-in">{receivedSection()}</div>}
          </Reorder.Group>
          )}
          </div>
        </div>

      </div>
    );
  };

  const navigation = {
    current: currentView,
    onChange: (view: MainView) => (view === 'cards' ? showCard('') : goTo(view)),
    onOpenMore: () => setIsMoreOpen(true),
    onAdd: visibleCategories.length > 0 ? () => setNewTransaction(
      // Na tela de um cartão, a compra nova já vem nele
      currentView === 'cards' && openCard && visibleCategories.includes('credit') ? { category: 'credit', cardId: openCard.id } : { category: null },
    ) : null,
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink font-sans pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-6 lg:pl-[96px] xl:pl-[224px]">
      <header className="sticky top-0 z-40 bg-canvas/95 border-b border-line px-3 sm:px-4 lg:px-8 py-3">
        <div className="max-w-6xl lg:max-w-[1520px] mx-auto flex flex-nowrap items-center gap-1.5 sm:gap-3">
          <div className="flex items-center gap-3 mr-auto min-w-0">
            <AppLogo className="lg:hidden w-10 h-10 rounded-xl" />
            {/* Sem API (modo offline) o selo aparece também no celular; no restante o título some abaixo de sm, sem deixar espaço vazio */}
            <h1 className={cn("font-bold text-lg leading-none font-display tracking-tight items-center gap-2", isMockApi ? "flex" : "hidden sm:flex")}>
              <span className="hidden sm:inline lg:hidden">Portal de Gastos</span>
              {/* No computador a marca fica no menu lateral; aqui, o nome da tela */}
              <span className="hidden lg:inline text-xl">{{ home: 'Início', cards: 'Cartões', reconcile: 'Conferir fatura', dashboard: 'Dashboard' }[currentView]}</span>
              {isMockApi && (
                <span
                  title="Sem API: os dados ficam só neste navegador"
                  className="text-xs font-bold uppercase tracking-wider text-info bg-info/10 border border-info/30 rounded-md px-1.5 py-0.5"
                >
                  {/* No celular só o ícone cabe ao lado do mês */}
                  <CloudOff className="w-4 h-4 sm:hidden" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Offline</span>
                </span>
              )}
            </h1>
          </div>

          <div className="shrink-0 flex items-center justify-between bg-surface border border-line rounded-xl p-0.5">
            <button
              onClick={() => changeMonth(subMonths(currentMonth, 1))}
              aria-label="Mês anterior"
              className="w-11 h-11 shrink-0 flex items-center justify-center hover:bg-raised rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsMonthPickerOpen(true)}
              aria-haspopup="dialog"
              title="Escolher mês"
              className="min-h-[44px] px-1 sm:px-3 font-bold text-sm capitalize min-w-[5.5rem] sm:min-w-[130px] text-center whitespace-nowrap rounded-lg hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              {/* Abreviado no celular para caber na mesma linha do cabeçalho; o nome completo fica no desktop */}
              <span key={monthKey} className={cn("inline-block", monthSlide)}>
                <span className="sm:hidden">{format(currentMonth, 'MMM yyyy', { locale: ptBR })}</span>
                <span className="hidden sm:inline">{format(currentMonth, 'MMMM yyyy', { locale: ptBR })}</span>
              </span>
              <ChevronDown className="inline-block w-3.5 h-3.5 ml-1 -mt-0.5 text-muted" aria-hidden="true" />
              <span className="sr-only">, escolher mês</span>
            </button>
            <span aria-live="polite" className="sr-only">{format(currentMonth, 'MMMM yyyy', { locale: ptBR })}</span>
            <button
              onClick={() => changeMonth(addMonths(currentMonth, 1))}
              aria-label="Próximo mês"
              className="w-11 h-11 shrink-0 flex items-center justify-center hover:bg-raised rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label="Buscar gastos em todos os meses"
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-line bg-surface text-muted hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            <Search className="w-5 h-5" aria-hidden="true" />
          </button>

          {!isMockApi && (
            <button
              type="button"
              onClick={openDetected}
              aria-label={`${detected.pendingCount > 0 ? `Compras detectadas: ${detected.pendingCount} para revisar` : 'Compras detectadas'}${pushEstado?.inscrito ? ', notificações ativadas' : ''}`}
              className={cn(
                "relative w-11 h-11 flex items-center justify-center rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70",
                detected.pendingCount > 0
                  ? "border-warn/40 bg-warn/10 text-warn"
                  : "border-line bg-surface text-muted hover:text-ink",
              )}
            >
              <Bell className="w-5 h-5" aria-hidden="true" />
              {detected.pendingCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-warn text-on-status text-xs font-bold flex items-center justify-center ring-2 ring-canvas"
                >
                  {detected.pendingCount}
                </span>
              )}
              {pushEstado?.inscrito && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-ok ring-2 ring-canvas"
                />
              )}
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl lg:max-w-[1584px] mx-auto px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-8 space-y-5">
        {showMigrationBanner && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-2xl border border-accent/30 bg-accent/5">
            <MonitorUp className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
            <p className="text-sm text-soft flex-1">
              Você tem <strong className="text-ink">{Object.keys(browserData!.monthlyData).length} mês(es)</strong> salvos
              só neste navegador, da versão anterior do app. Envie para sua conta para não perder nada.
            </p>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsDataModalOpen(true)}
                className="bg-accent-solid hover:bg-accent-solid-hover text-on-accent text-sm font-bold px-4 min-h-[44px] rounded-xl transition-colors"
              >
                Enviar para minha conta
              </button>
              <button
                type="button"
                onClick={() => setHideMigrationBanner(true)}
                className="text-sm text-muted hover:text-ink px-3 min-h-[44px] rounded-xl transition-colors"
              >
                Agora não
              </button>
            </div>
          </div>
        )}

        <motion.div
          aria-busy={data.isFetchingMonth}
          className={cn("relative transition-opacity", isShowingOtherMonth && "opacity-50 pointer-events-none")}
          // pan-y: o navegador continua cuidando do scroll vertical; o horizontal chega ao gesto
          style={{ touchAction: currentView === 'home' ? 'pan-y' : undefined }}
          onPanStart={handleSwipeStart}
          onPanEnd={handleSwipeEnd}
        >
          <AnimatePresence>
            {!swipeHintSeen && currentView === 'home' && month && (
              <SwipeHint onDismiss={dismissSwipeHint} />
            )}
          </AnimatePresence>
          <AnimatePresence mode="wait">
            <motion.div
              key={isWide ? (currentView === 'reconcile' ? 'cards' : currentView) : currentView === 'cards' ? `cards-${openCardId}` : currentView}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              {renderMain()}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </main>

      <MoreModal
        isOpen={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        user={session.user}
        onOpenTags={canManage ? () => setIsTagsModalOpen(true) : undefined}
        onOpenSharing={() => setIsSharingOpen(true)}
        // Um mês passado pode ser de uma divisão que já terminou
        sharingName={month && month.monthKey >= format(new Date(), 'yyyy-MM') ? month.sharedWith ?? month.received?.name : undefined}
        onOpenBackup={() => setIsDataModalOpen(true)}
        // Administrador (com a tela Usuários) troca a senha na própria linha de lá; os demais, por aqui
        onChangePassword={!isMockApi && session.user.isAdmin ? undefined : () => setIsChangePasswordModalOpen(true)}
        onOpenUsers={!isMockApi && session.user.isAdmin ? () => setIsUsersModalOpen(true) : undefined}
        onOpenSettings={isMockApi ? undefined : () => setIsSettingsOpen(true)}
        onOpenAccessKeys={isMockApi ? undefined : () => setIsAccessKeysOpen(true)}
        hasAccessKey={passkey.mark?.userId === session.user.id}
        onLogout={onLogout}
        themeChoice={themeChoice}
        onChangeTheme={onChangeTheme}
        showPig={showPig}
        onTogglePig={() => {
          setShowPig(v => !v);
          // Ao voltar, não repete o último comentário
          setPig(null);
          setConfettiAt(null);
        }}
      />

      <SharingModal isOpen={isSharingOpen} onClose={() => setIsSharingOpen(false)} onChanged={data.reload} />
      <AccessKeysModal isOpen={isAccessKeysOpen} onClose={() => setIsAccessKeysOpen(false)} user={session.user} passkey={passkey} />
      <AccessKeyInvite
        isOpen={invitePasskey && isInviteReady && !isSalaryModalOpen}
        onClose={onInviteClosed}
        user={session.user}
        passkey={passkey}
      />

      <TagsModal
        isOpen={isTagsModalOpen}
        onClose={() => setIsTagsModalOpen(false)}
        tags={tags}
        onAdd={async name => !!await addTag(name)}
        onRename={renameTag}
        onRemove={removeTag}
      />

      <CardModal
        target={cardForm}
        onClose={() => setCardForm(null)}
        onSave={(card, id) => (id ? updateCard(id, card) : addCard(card))}
        onRemove={id => void removeCard(id)}
      />

      <MonthPickerModal
        isOpen={isMonthPickerOpen}
        onClose={() => setIsMonthPickerOpen(false)}
        selected={currentMonth}
        onSelect={month => changeMonth(month)}
      />

      <NewTransactionModal
        isOpen={newTransaction !== null}
        onClose={() => setNewTransaction(null)}
        initialCategory={newTransaction?.category ?? null}
        initial={newTransaction?.cardId ? { cardId: newTransaction.cardId } : undefined}
        categories={visibleCategories}
        monthKey={monthKey}
        monthName={monthName}
        cards={cards}
        tags={tags}
        onCreateTag={addTag}
        onAdd={addTransaction}
      />

      {/* O painel fica escondido enquanto a janela de inclusão está aberta e volta quando ela fecha */}
      <DetectedPurchasesModal
        isOpen={isDetectedOpen && !including && !linking && !grouping}
        onClose={() => setIsDetectedOpen(false)}
        purchases={detected.items}
        matches={detectedMatches.matches}
        planOf={planOf}
        resolving={resolving}
        cards={cards}
        tags={tags}
        onChooseCard={(p, card) => void chooseDetectedCard(p, card)}
        onResolveAll={list => void resolveAll(list)}
        onConfirmMatch={(p, m) => void confirmMatch(p, m)}
        onUpdateMatch={(p, m) => void updateMatch(p, m)}
        onAddToGroup={(p, group) => void addToGroup(p, group)}
        onReviewGroup={(purchase, group) => setGrouping({ purchase, group })}
        onSeparate={p => void startInclude(p, true)}
        sharedPercent={month?.sharedPercent ?? 100}
        onLink={p => setLinking(p)}
        monthKey={monthKey}
        available={month ? Math.max(0, month.totals.balance - month.targetReserve) : 0}
        hideValues={hideValues}
        cardName={p => cardOfDetected(p)?.name}
        onInclude={(p, plan) => void quickInclude(p, plan)}
        onEdit={p => void startInclude(p)}
        onRemovePlace={p => void removeDetectedPlace(p)}
        onDiscard={p => void discardDetected(p)}
        onRestore={p => void detected.setStatus(p.id, 'pending')}
        onOpenSettings={() => {
          setIsDetectedOpen(false);
          setIsSettingsOpen(true);
        }}
      />

      {month && isTodayMonth && (
        <CanIBuyModal isOpen={isBuyOpen} onClose={() => setIsBuyOpen(false)} month={month} hideValues={hideValues} />
      )}

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        cards={cards}
        tags={tags}
        hideValues={hideValues}
        onOpenHit={openSearchHit}
        onAsk={canAsk ? () => {
          setIsSearchOpen(false);
          setIsAskOpen(true);
        } : undefined}
      />

      <AskModal
        isOpen={isAskOpen}
        onClose={() => setIsAskOpen(false)}
        onSearch={() => {
          setIsAskOpen(false);
          setIsSearchOpen(true);
        }}
        cards={cards}
        tags={tags}
        hideValues={hideValues}
        showUsage={canManage}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => {
          setIsSettingsOpen(false);
          // Atualiza a bolinha do sino com o estado real após ativar/desativar em Configurações
          carregarEstadoPush().then(setPushEstado);
        }}
      />

      <LinkTransactionModal
        isOpen={linking !== null && !grouping}
        onClose={() => setLinking(null)}
        purchase={linking}
        transactions={linking ? detectedMatches.transactionsOf(linking) : []}
        hidden={linking ? detectedMatches.hiddenOf(linking) : []}
        onChoose={t => void linkTransaction(t)}
        onChooseGroup={group => linking && setGrouping({ purchase: linking, group })}
      />

      {/* "Voltar" retorna à escolha do lançamento, se veio de lá; fechar volta para a lista de compras */}
      <AddToGroupModal
        purchase={grouping?.purchase ?? null}
        group={grouping?.group ?? null}
        cards={cards}
        card={grouping ? cardOfDetected(grouping.purchase) : undefined}
        asksCard={!!grouping && needsCard(grouping.group.category, cards, cardOfDetected(grouping.purchase)?.id)}
        isLinked={!!grouping && linkOf(grouping.purchase, detectedMatches.links)?.appName === grouping.group.description}
        hideValues={hideValues}
        busy={resolving !== null}
        onChooseCard={card => grouping && void chooseDetectedCard(grouping.purchase, card)}
        onConfirm={remember => grouping && void addToGroup(grouping.purchase, grouping.group, remember)}
        onSeparate={() => {
          if (!grouping) return;
          void startInclude(grouping.purchase, true);
          setGrouping(null);
          setLinking(null);
        }}
        onBack={() => setGrouping(null)}
        onClose={() => {
          setGrouping(null);
          setLinking(null);
        }}
      />

      <NewTransactionModal
        isOpen={including !== null}
        onClose={() => setIncluding(null)}
        title="Incluir compra detectada"
        initialCategory={includeCategory}
        categories={visibleCategories}
        monthKey={including ? including.purchase.date.slice(0, 7) : monthKey}
        monthName={including ? format(new Date(`${including.purchase.date.slice(0, 7)}-01T12:00:00`), 'MMMM yyyy', { locale: ptBR }) : monthName}
        cards={cards}
        tags={tags}
        initial={includeInitial}
        onCreateTag={addTag}
        onAdd={includeDetected}
      />

      <SectionsModal
        isOpen={isSectionsModalOpen && !!month}
        onClose={() => setIsSectionsModalOpen(false)}
        monthName={monthName}
        hidden={month?.hiddenCategories ?? []}
        order={sectionOrder}
        onMove={moveSection}
        counts={Object.fromEntries(CATEGORY_ORDER.map(c => [c, month?.transactions.filter(t => t.category === c).length ?? 0])) as Record<Category, number>}
        onChange={changeSectionVisibility}
        monthSaved={month?.saved ?? false}
        onResetMonth={resetMonth}
      />

      <SalaryModal
        isOpen={isSalaryModalOpen}
        onClose={() => setIsSalaryModalOpen(false)}
        onSave={saveSalary}
        monthName={format(currentMonth, 'MMMM yyyy', { locale: ptBR })}
        estimatedPreviousBalance={month?.carryOverBalance}
      />

      <DataModal
        isOpen={isDataModalOpen}
        onClose={() => setIsDataModalOpen(false)}
        onExport={exportBackup}
        onImport={importData}
        lastBackupAt={lastBackupAt}
        browserData={browserData}
        browserDataMigratedAt={migratedAt}
      />

      {/* Só existe para administrador (o item do menu também): a API confere o perfil em cada ação */}
      {!isMockApi && session.user.isAdmin && (
        <UsersModal
          isOpen={isUsersModalOpen}
          onClose={() => setIsUsersModalOpen(false)}
          currentUserId={session.user.id}
          onChangeOwnPassword={() => {
            setIsUsersModalOpen(false);
            setIsChangePasswordModalOpen(true);
          }}
        />
      )}

      <ChangePasswordModal
        isOpen={isChangePasswordModalOpen}
        onClose={() => setIsChangePasswordModalOpen(false)}
      />

      {showPig && month && currentView === 'home' && (
        <PigPeek
          mood={moodOf(availableOf(month) >= AVAILABLE_HIGH ? 'alta' : availableOf(month) >= AVAILABLE_MEDIUM ? 'media' : 'baixa', month.totals.balance, new Date().getHours())}
          event={pig?.isPeeking ? pig.event : null}
        />
      )}
      <Confetti at={confettiAt} />

      <SideNav {...navigation} />
      <BottomTabBar {...navigation} />
    </div>
  );
}
