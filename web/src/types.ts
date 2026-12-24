/** shared = gasto dividido com outra pessoa (no saldo entra só a sua parte) */
export type Category = 'fixed' | 'credit' | 'pix' | 'extra' | 'income' | 'shared';

/** Item de um lançamento agrupado (ex.: cada corrida dentro de "Uber") */
export interface TransactionItem {
  id: string;
  description: string;
  value: number;
  date: string; // yyyy-MM-dd
  /** Tag própria do item (vazio = vale a tag do grupo) */
  tagId?: string;
  /** Cartão próprio do item (vazio = vale o cartão do grupo) */
  cardId?: string;
}

export interface Transaction {
  id: string;
  description: string;
  /** Em lançamentos agrupados, é a soma dos itens */
  value: number;
  date: string; // yyyy-MM-dd
  category: Category;
  cardId?: string;
  totalInstallments?: number;
  currentInstallment?: number;
  /** Preenchido = lançamento agrupado */
  items?: TransactionItem[];
  /** Só compartilhados: é copiado para os próximos meses */
  recurring?: boolean;
  /** Tag que classifica a compra (no máximo uma) */
  tagId?: string;
  /** Onde a compra foi feita (ver lib/place.ts). Só na compra em si: parcelas e cópias dos outros meses não têm */
  place?: string;
}

// Campos preenchidos no formulário de um lançamento
export type TransactionDraft = Pick<Transaction, 'description' | 'value' | 'date' | 'cardId' | 'totalInstallments' | 'currentInstallment' | 'recurring' | 'tagId'> & {
  items?: Omit<TransactionItem, 'id'>[];
  /** Ausente = fica como está; null = apaga */
  place?: string | null;
};

/** Marcador criado pelo usuário (ex.: Mercado, Transporte) */
export interface Tag {
  id: string;
  name: string;
  /** false = excluída: só aparece nos lançamentos antigos, não pode ser escolhida */
  active: boolean;
}

export interface CreditCard {
  id: string;
  name: string;
  limit: number;
  closingDay: number;
  /** Finais ou nomes que o banco usa nos avisos (ver lib/cardIdentity.ts). Ausente ao salvar = não altera */
  identifiers?: string[];
}

export interface Totals {
  income: number;
  fixed: number;
  credit: number;
  pix: number;
  extra: number;
  /** Total dos compartilhados (valor cheio) */
  shared: number;
  /** Sua parte nos compartilhados — é o que entra em expenses */
  sharedMine: number;
  expenses: number;
  balance: number;
}

/** Mês já calculado pela API (saldo anterior, totais, meses derivados) */
export interface MonthView {
  monthKey: string; // yyyy-MM
  saved: boolean; // false = mês ainda não editado, derivado do anterior
  salary: number;
  targetReserve: number;
  /** Sua parte (0–100%) nos gastos compartilhados */
  sharedPercent: number;
  carryOverBalance: number;
  /** true = carryOverBalance foi digitado pelo usuário; false = calculado automaticamente */
  carryOverBalanceInformed: boolean;
  totals: Totals;
  transactions: Transaction[];
  cardUsage: Record<string, number>;
  /** Categorias escondidas neste mês: os lançamentos vêm na lista, mas não contam nos totais */
  hiddenCategories: Category[];
  /** Quem vê os seus compartilhados neste mês */
  sharedWith?: string;
  /** Compartilhados de quem divide com você: só leitura, e a sua parte já está em totals.expenses */
  received?: ReceivedShared;
  /** Anotação livre do mês (lembrete); não entra em nenhum cálculo. undefined = sem anotação */
  note?: string;
}

export interface ReceivedShared {
  /** Primeiro nome de quem lança */
  name: string;
  /** A sua parte (0–100%): o que sobra da parte de quem lança */
  percent: number;
  total: number;
  mine: number;
  transactions: Transaction[];
}

export interface Sharing {
  /** Código gerado e ainda não usado */
  invite?: { code: string; expiresAt: string };
  /** Quem vê os seus compartilhados */
  showingTo?: { name: string; since: string };
  /** De quem você vê os compartilhados */
  seeing?: { name: string; since: string };
}

export interface InvitePreview {
  name: string;
  monthKey: string;
  percent: number;
  total: number;
  mine: number;
  /** Gastos seus com o mesmo nome de algum compartilhado: podem contar em dobro */
  similar: { description: string; value: number }[];
}

/** Campos do mês que podem ser alterados (os ausentes ficam como estão) */
export interface MonthChanges {
  salary?: number;
  targetReserve?: number;
  sharedPercent?: number;
  /** Quanto sobrou na conta no mês anterior; substitui o cálculo automático */
  previousBalance?: number;
  /** Anotação livre do mês; string vazia apaga */
  note?: string;
}

export interface HistoryPoint {
  monthKey: string;
  income: number;
  expenses: number;
  balance: number;
}

/** Parte de um lançamento encontrado que está num cartão */
export interface CardMatch {
  cardId: string;
  value: number;
  /** Itens a destacar; quando o cartão tem só parte do grupo, são os itens dele */
  items: string[];
}

/** Lançamento encontrado pela busca (lupa) */
export interface SearchHit {
  id: string;
  monthKey: string;
  date: string; // yyyy-MM-dd
  description: string;
  category: CategoriaGasto;
  /** O que conta para você: nos compartilhados só a sua parte; num grupo achado por item, só esses itens */
  value: number;
  /** O valor encontrado em cada cartão (um grupo pode ter itens em cartões diferentes; vazio = sem cartão) */
  byCard: CardMatch[];
  tagId?: string;
  /** Itens do grupo que bateram com a busca (vazio = bateu pela descrição ou pela tag) */
  items: string[];
  /** Quem lançou, quando é um compartilhado de quem divide com você (só leitura) */
  from?: string;
}

export interface SearchResult {
  term: string;
  from: string;
  to: string;
  total: number;
  count: number;
  /** Um por mês do período, inclusive os zerados */
  byMonth: { monthKey: string; total: number }[];
  /** Do mais recente para o mais antigo */
  hits: SearchHit[];
}

/** "alta" | "baixa" | "estavel" */
export type Direcao = 'alta' | 'baixa' | 'estavel';

export interface Tendencia {
  gastosAtual: number;
  mediaAnterior: number;
  /** null = sem base de comparação */
  percentualVariacao: number | null;
  direcao: Direcao;
}

/** Categorias de gasto consideradas para a variação (compartilhado = só a parte do usuário) */
export type CategoriaGasto = 'fixed' | 'credit' | 'pix' | 'extra' | 'shared';

export interface CategoriaVariacao {
  categoria: CategoriaGasto;
  valorAtual: number;
  mediaAnterior: number;
  /** null = categoria nova, sem base de comparação */
  percentualVariacao: number | null;
}

export interface GastoPorTag {
  /** undefined = lançamentos sem tag */
  tagId?: string;
  tagNome: string;
  valor: number;
  percentual: number;
}

export interface MaiorGasto {
  descricao: string;
  categoria: CategoriaGasto | 'income';
  valor: number;
  data: string;
}

export interface ProjecaoMes {
  diasPassados: number;
  diasNoMes: number;
  gastosAteAgora: number;
  gastosProjetados: number;
  saldoProjetado: number;
}

export interface MesCategoria {
  monthKey: string;
  fixed: number;
  credit: number;
  pix: number;
  extra: number;
  shared: number;
}

export interface Insights {
  mesesComparados: number;
  tendencia: Tendencia | null;
  categoriasVariacao: CategoriaVariacao[];
  gastosPorTag: GastoPorTag[];
  maioresGastos: MaiorGasto[];
  /** null fora do mês corrente de verdade */
  projecao: ProjecaoMes | null;
  evolucaoPorCategoria: MesCategoria[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  /** Só administradores veem a tela Usuários (a API confere de novo em cada ação) */
  isAdmin?: boolean;
}

/** Linha da tela Usuários */
export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
}

export interface Session {
  /** Só usado no modo mock (offline); na API real o token fica num cookie httpOnly, nunca aqui. */
  token?: string;
  expiresAt: string;
  user: User;
}

// ---------- Formato antigo (localStorage / arquivo de backup) ----------

export interface MonthlyData {
  month: string; // YYYY-MM
  salary: number;
  carryOverBalance: number;
  /** Quanto sobrou no mês anterior, digitado pelo usuário (ausente = cálculo automático) */
  previousBalance?: number | null;
  /** Anotação do mês */
  note?: string | null;
  targetReserve: number;
  /** Ausente em backups antigos (= 60%) */
  sharedPercent?: number;
  transactions: Transaction[];
}

export interface AppState {
  /** active false = cartão removido (ausente em backups antigos) */
  cards: (CreditCard & { active?: boolean | null })[];
  /** Ausente em backups antigos */
  tags?: { id: string; name: string; active?: boolean }[];
  /** Categoria escondida → primeiro mês em que deixa de contar. Ausente em backups antigos */
  hiddenCategories?: Partial<Record<Category, string>> | null;
  /** Nomes aprendidos na conciliação: só passam pelo front a caminho da API */
  storeAliases?: unknown[] | null;
  monthlyData: Record<string, MonthlyData>;
}

// ---------- Conferência de fatura ----------

export type InvoiceStatus = 'found' | 'possible' | 'pending' | 'partial';
export type InvoiceRefundKind = 'cancelled' | 'suggested' | 'partial' | 'unmatched';

/** Lançamento (ou item de grupo) do app que corresponde a uma compra da fatura */
export interface InvoiceMatch {
  transactionId: string;
  /** Preenchido quando é um item de um lançamento agrupado */
  itemId?: string;
  description: string;
  value: number;
  date: string; // yyyy-MM-dd
  previousMonth: boolean;
}

/** Como uma descrição da fatura se chama no app, ou que ela deve ser ignorada */
export interface InvoiceLink {
  /** Ausente quando vale só para a conferência atual */
  id?: string;
  description: string;
  appName?: string;
  category?: Category;
  tagId?: string;
  ignore: boolean;
}

export type InvoiceLinkInput = Omit<InvoiceLink, 'id' | 'ignore'> & { ignore?: boolean };

// ---------- Compras detectadas (atalho do iPhone) ----------

export type DetectedStatus = 'pending' | 'included' | 'discarded';

/** Aviso de compra enviado pelo atalho do iPhone; só conta no mês depois de incluído */
export interface DetectedPurchase {
  id: string;
  store: string;
  value: number;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm
  /** Só os 4 últimos dígitos */
  cardLast4: string;
  /** Nome do cartão, para os bancos que não informam o final */
  cardName?: string;
  /** Onde o iPhone estava (ver lib/place.ts); só nas pendentes */
  place?: string;
  status: DetectedStatus;
}

/** Aparelho que entra com a biometria */
export interface AccessKey {
  id: string;
  /** Identificador da chave no aparelho (base64url) */
  credential: string;
  /** "iPhone", "Computador"... */
  device: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface CaptureKeyStatus {
  active: boolean;
  /** Começo da chave, para reconhecer a ativa */
  prefix?: string;
  createdAt?: string;
  lastUsedAt?: string;
}

export interface InvoicePurchase {
  link?: InvoiceLink;
  line: number;
  date: string;
  description: string;
  value: number;
  /** Ex.: "4/6" */
  installment?: string;
  status: InvoiceStatus;
  reason?: string;
  match?: InvoiceMatch;
}

export interface InvoiceRefund {
  line: number;
  description: string;
  value: number;
  kind: InvoiceRefundKind;
  purchaseDescription?: string;
  purchaseValue?: number;
  remaining: number;
}

/** Várias compras da fatura relacionadas a um único lançamento (ou grupo) do app */
export interface InvoiceGroup {
  id: string;
  description: string;
  type: 'consolidated' | 'partial';
  appTotal: number;
  invoiceTotal: number;
  /** Fatura − app: positivo = falta anotar */
  difference: number;
  lines: number[];
}

/** Arquivo escolhido para conferir: texto do CSV ou PDF em Base64 */
export interface InvoiceFile {
  name: string;
  content: string;
  isPdf: boolean;
}

export interface InvoiceAnalysis {
  cardId: string;
  bank: string;
  /** PDF sem leitor próprio: o resultado precisa ser conferido */
  genericReading: boolean;
  monthKey: string;
  summary: {
    net: number;
    found: number;
    possible: number;
    pending: number;
    /** Quanto a fatura excede o app nos agrupamentos parciais */
    groupShortfall: number;
    ignoredPayments: number;
    balance: number;
    balanceWithPending: number;
    /** Total lido − total informado; ausente se não foi informado */
    difference?: number;
  };
  purchases: InvoicePurchase[];
  refunds: InvoiceRefund[];
  groups: InvoiceGroup[];
  onlyInApp: (InvoiceMatch & { possibleDuplicate: boolean })[];
}
