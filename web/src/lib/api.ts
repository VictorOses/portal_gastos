import { AccessKey, AppState, CaptureKeyStatus, Category, CategoriaGasto, CreditCard, DetectedPurchase, DetectedStatus, Direcao, GastoPorTag, HistoryPoint, Insights, InvitePreview, InvoiceAnalysis, InvoiceFile, InvoiceLink, InvoiceLinkInput, MaiorGasto, ManagedUser, MesCategoria, MonthChanges, MonthView, SearchResult, Session, Sharing, Tag, Transaction, TransactionDraft, User } from '../types';
import { ApiError, ImportResult } from './apiError';
import { createMockApi } from './mockApi';
import type { PasskeyOptions } from './passkey';
import type { AskAnswer, AskMode, AskQuery, AskStatus } from './question';

export { ApiError } from './apiError';
export type { ImportResult } from './apiError';

// Em desenvolvimento o Vite repassa /api para a API .NET (ver vite.config.ts).
// Em produção, o front e a API ficam em domínios diferentes (ex.: Render), então a URL completa
// vem da variável de build VITE_API_URL (ex.: https://portal-gastos-api.onrender.com/api).
const BASE_URL = import.meta.env.VITE_API_URL || '/api';

const OFFLINE_MESSAGE = 'Não foi possível conectar à API. Verifique se ela está rodando (dotnet run em api/ApiPortalGastos).';

/** "pnpm dev:mock": o front simula a API no próprio navegador (ver mockApi.ts) */
export const isMockApi = import.meta.env.MODE === 'mock';

// Token do modo mock (offline) — na API real a sessão vai num cookie httpOnly, nunca aqui;
// mantido só para o mockApi.ts encontrar o "usuário logado" na simulação local.
let mockToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function configureApi(token: string | null, handleUnauthorized: () => void) {
  mockToken = token;
  onUnauthorized = handleUnauthorized;
}

const AUTH_PATHS_SEM_SESSAO = ['/auth/login', '/auth/registrar', '/auth/chave-de-acesso', '/auth/chave-de-acesso/opcoes'];

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      credentials: 'include', // envia/recebe o cookie httpOnly de sessão (front e API em domínios diferentes em produção)
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, OFFLINE_MESSAGE);
  }

  // Login/registro devolvendo 401/400 é credencial errada, não sessão expirada — não desloga.
  if (response.status === 401 && !AUTH_PATHS_SEM_SESSAO.includes(path)) onUnauthorized?.();

  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
    // Sem corpo JSON e erro 5xx = o proxy do Vite não alcançou a API
    if (!problem && response.status >= 500) throw new ApiError(response.status, OFFLINE_MESSAGE);
    throw new ApiError(response.status, problem?.detail ?? problem?.title ?? `Erro ${response.status}`);
  }

  return response.status === 204 ? (undefined as T) : response.json();
}

// ---------- Mapeamento API (português) <-> front ----------

const CATEGORY_TO_API: Record<Category, string> = {
  fixed: 'GastoFixo',
  credit: 'CartaoCredito',
  pix: 'Pix',
  extra: 'GastoExtra',
  income: 'Receita',
  shared: 'Compartilhado',
};
const CATEGORY_FROM_API = Object.fromEntries(
  Object.entries(CATEGORY_TO_API).map(([front, api]) => [api, front]),
) as Record<string, Category>;

interface UsuarioDto { id: string; nome: string; email: string; administrador?: boolean }
interface UsuarioAdminDto { id: string; nome: string; email: string; administrador: boolean; criadoEm: string }
interface AuthResponse { expiraEm: string; usuario: UsuarioDto }
interface ChaveDeAcessoDto { id: string; credencial: string; aparelho: string; criadaEm: string; ultimoUsoEm: string | null }
interface PedidoDeChaveDeAcessoDto { id: string; opcoes: PasskeyOptions }
interface CartaoDto { id: string; nome: string; limite: number; diaFechamento: number; identificacoes?: string[] }
interface TagDto { id: string; nome: string; ativa: boolean }
interface LancamentoDto {
  id: string;
  categoria: string;
  descricao: string;
  valor: number;
  data: string;
  cartaoId: string | null;
  parcelaAtual: number | null;
  totalParcelas: number | null;
  itens: { id: string; descricao: string; valor: number; data: string; tagId: string | null; cartaoId: string | null }[];
  recorrente: boolean;
  tagId: string | null;
  local: string | null;
}
interface MesDto {
  competencia: string;
  salvo: boolean;
  salario: number;
  reservaDesejada: number;
  percentualCompartilhado: number;
  saldoAnterior: number;
  saldoAnteriorInformado: boolean;
  totais: {
    receita: number; fixos: number; cartao: number; pix: number; extras: number;
    compartilhados: number; minhaParteCompartilhados: number; gastos: number; saldo: number;
  };
  lancamentos: LancamentoDto[];
  usoCartoes: Record<string, number>;
  categoriasOcultas: string[];
  nota: string | null;
  compartilhadoCom: string | null;
  recebido: RecebidoDto | null;
}
interface RecebidoDto {
  deQuem: string; meuPercentual: number; total: number; minhaParte: number;
  lancamentos: {
    id: string; descricao: string; valor: number; data: string; parcelaAtual: number | null; totalParcelas: number | null; recorrente: boolean;
    itens: { id: string; descricao: string; valor: number; data: string }[];
  }[];
}
interface PessoaCompartilhandoDto { nome: string; desde: string }
interface CompartilhamentoDto {
  convite: { codigo: string; expiraEm: string } | null;
  mostrandoPara: PessoaCompartilhandoDto | null;
  vendo: PessoaCompartilhandoDto | null;
}
interface PreviaDoCompartilhamentoDto {
  nome: string; competencia: string; meuPercentual: number; total: number; minhaParte: number; parecidos: { descricao: string; valor: number }[];
}
interface HistoricoItemDto { competencia: string; entradas: number; gastos: number; saldoFinal: number }
interface BuscaLancamentoDto {
  id: string; competencia: string; data: string; descricao: string; categoria: string; valor: number;
  cartaoId: string | null; tagId: string | null; itens: string[];
  porCartao: { cartaoId: string; valor: number; itens: string[] }[];
  deQuem: string | null;
}
interface BuscaResultadoDto {
  termo: string; de: string; ate: string; total: number; quantidade: number;
  porMes: { competencia: string; total: number }[]; lancamentos: BuscaLancamentoDto[];
}
interface FiltrosDaPerguntaDto {
  modo: string; de: string; ate: string; termo: string; categoria: string | null; cartaoId: string | null;
  continuacao: boolean; periodoPadrao: boolean;
}
interface PerguntaRespostaDto { entendida: boolean; filtros: FiltrosDaPerguntaDto | null; resultado: BuscaResultadoDto | null }
interface TendenciaDto { gastosAtual: number; mediaAnterior: number; percentualVariacao: number | null; direcao: string }
interface CategoriaVariacaoDto { categoria: string; valorAtual: number; mediaAnterior: number; percentualVariacao: number | null }
interface GastoPorTagDto { tagId: string | null; tagNome: string; valor: number; percentual: number }
interface MaiorGastoDto { descricao: string; categoria: string; valor: number; data: string }
interface ProjecaoMesDto { diasPassados: number; diasNoMes: number; gastosAteAgora: number; gastosProjetados: number; saldoProjetado: number }
interface MesCategoriaDto { competencia: string; fixos: number; cartao: number; pix: number; extras: number; compartilhados: number }
interface InsightsDto {
  mesesComparados: number;
  tendencia: TendenciaDto | null;
  categoriasVariacao: CategoriaVariacaoDto[];
  gastosPorTag: GastoPorTagDto[];
  maioresGastos: MaiorGastoDto[];
  projecao: ProjecaoMesDto | null;
  evolucaoPorCategoria: MesCategoriaDto[];
}

const toSession = (r: AuthResponse): Session => ({
  expiresAt: r.expiraEm,
  user: { id: r.usuario.id, name: r.usuario.nome, email: r.usuario.email, isAdmin: r.usuario.administrador === true },
});

const toManagedUser = (u: UsuarioAdminDto): ManagedUser => ({
  id: u.id, name: u.nome, email: u.email, isAdmin: u.administrador, createdAt: u.criadoEm,
});

const toSearchResult = (r: BuscaResultadoDto): SearchResult => ({
  term: r.termo,
  from: r.de,
  to: r.ate,
  total: r.total,
  count: r.quantidade,
  byMonth: r.porMes.map(m => ({ monthKey: m.competencia, total: m.total })),
  hits: r.lancamentos.map(l => ({
    id: l.id,
    monthKey: l.competencia,
    date: l.data,
    description: l.descricao,
    category: CATEGORY_FROM_API[l.categoria] as CategoriaGasto,
    value: l.valor,
    byCard: l.porCartao.map(c => ({ cardId: c.cartaoId, value: c.valor, items: c.itens })),
    from: l.deQuem ?? undefined,
    tagId: l.tagId ?? undefined,
    items: l.itens,
  })),
});

const ASK_MODE_TO_API: Record<AskMode, string> = { total: 'Total', topMonth: 'MesMaisAlto', semesters: 'Semestres' };
const ASK_MODE_FROM_API = Object.fromEntries(
  Object.entries(ASK_MODE_TO_API).map(([front, api]) => [api, front]),
) as Record<string, AskMode>;

const toCard = (c: CartaoDto): CreditCard => ({ id: c.id, name: c.nome, limit: c.limite, closingDay: c.diaFechamento, identifiers: c.identificacoes ?? [] });
const fromCard = (c: Omit<CreditCard, 'id'>) => ({ nome: c.name, limite: c.limit, diaFechamento: c.closingDay, identificacoes: c.identifiers });

const toTag = (t: TagDto): Tag => ({ id: t.id, name: t.nome, active: t.ativa });

const toTransaction = (l: LancamentoDto): Transaction => ({
  id: l.id,
  category: CATEGORY_FROM_API[l.categoria],
  description: l.descricao,
  value: l.valor,
  date: l.data,
  cardId: l.cartaoId ?? undefined,
  currentInstallment: l.parcelaAtual ?? undefined,
  totalInstallments: l.totalParcelas ?? undefined,
  items: l.itens.length > 0
    ? l.itens.map(i => ({ id: i.id, description: i.descricao, value: i.valor, date: i.data, tagId: i.tagId ?? undefined, cardId: i.cartaoId ?? undefined }))
    : undefined,
  recurring: l.recorrente || undefined,
  tagId: l.tagId ?? undefined,
  place: l.local ?? undefined,
});

const toMonth = (m: MesDto): MonthView => ({
  monthKey: m.competencia,
  saved: m.salvo,
  salary: m.salario,
  targetReserve: m.reservaDesejada,
  sharedPercent: m.percentualCompartilhado,
  carryOverBalance: m.saldoAnterior,
  carryOverBalanceInformed: m.saldoAnteriorInformado,
  totals: {
    income: m.totais.receita,
    fixed: m.totais.fixos,
    credit: m.totais.cartao,
    pix: m.totais.pix,
    extra: m.totais.extras,
    shared: m.totais.compartilhados,
    sharedMine: m.totais.minhaParteCompartilhados,
    expenses: m.totais.gastos,
    balance: m.totais.saldo,
  },
  transactions: m.lancamentos.map(toTransaction),
  cardUsage: m.usoCartoes,
  hiddenCategories: m.categoriasOcultas.map(c => CATEGORY_FROM_API[c]).filter(Boolean),
  note: m.nota ?? undefined,
  sharedWith: m.compartilhadoCom ?? undefined,
  received: m.recebido ? {
    name: m.recebido.deQuem,
    percent: m.recebido.meuPercentual,
    total: m.recebido.total,
    mine: m.recebido.minhaParte,
    transactions: m.recebido.lancamentos.map((l): Transaction => ({
      id: l.id,
      category: 'shared',
      description: l.descricao,
      value: l.valor,
      date: l.data,
      currentInstallment: l.parcelaAtual ?? undefined,
      totalInstallments: l.totalParcelas ?? undefined,
      items: l.itens.length > 0 ? l.itens.map(i => ({ id: i.id, description: i.descricao, value: i.valor, date: i.data })) : undefined,
      recurring: l.recorrente || undefined,
    })),
  } : undefined,
});

const toPerson = (p: PessoaCompartilhandoDto | null) => (p ? { name: p.nome, since: p.desde } : undefined);
const toSharing = (c: CompartilhamentoDto): Sharing => ({
  invite: c.convite ? { code: c.convite.codigo, expiresAt: c.convite.expiraEm } : undefined,
  showingTo: toPerson(c.mostrandoPara),
  seeing: toPerson(c.vendo),
});

const toMesCategoria = (m: MesCategoriaDto): MesCategoria => ({
  monthKey: m.competencia,
  fixed: m.fixos,
  credit: m.cartao,
  pix: m.pix,
  extra: m.extras,
  shared: m.compartilhados,
});

const toInsights = (i: InsightsDto): Insights => ({
  mesesComparados: i.mesesComparados,
  tendencia: i.tendencia && {
    gastosAtual: i.tendencia.gastosAtual,
    mediaAnterior: i.tendencia.mediaAnterior,
    percentualVariacao: i.tendencia.percentualVariacao,
    direcao: i.tendencia.direcao as Direcao,
  },
  categoriasVariacao: i.categoriasVariacao.map(c => ({
    categoria: CATEGORY_FROM_API[c.categoria] as CategoriaGasto,
    valorAtual: c.valorAtual,
    mediaAnterior: c.mediaAnterior,
    percentualVariacao: c.percentualVariacao,
  })),
  gastosPorTag: i.gastosPorTag.map((g): GastoPorTag => ({
    tagId: g.tagId ?? undefined,
    tagNome: g.tagNome,
    valor: g.valor,
    percentual: g.percentual,
  })),
  maioresGastos: i.maioresGastos.map((g): MaiorGasto => ({
    descricao: g.descricao,
    categoria: CATEGORY_FROM_API[g.categoria] as MaiorGasto['categoria'],
    valor: g.valor,
    data: g.data,
  })),
  projecao: i.projecao,
  evolucaoPorCategoria: i.evolucaoPorCategoria.map(toMesCategoria),
});

const fromDraft = (draft: TransactionDraft) => ({
  descricao: draft.description,
  valor: draft.value,
  data: draft.date,
  cartaoId: draft.cardId ?? null,
  parcelaAtual: draft.currentInstallment ?? null,
  totalParcelas: draft.totalInstallments ?? null,
  itens: draft.items?.map(i => ({ descricao: i.description, valor: i.value, data: i.date, tagId: i.tagId ?? null, cartaoId: i.cardId ?? null })) ?? null,
  recorrente: draft.recurring ?? false,
  tagId: draft.tagId ?? null,
  // Ausente não vai no JSON (a API mantém o que tem); vazio apaga
  local: draft.place === null ? '' : draft.place,
});

// ---------- Endpoints ----------

// ---------- Conferência de fatura ----------

interface ReferenciaAppDto { lancamentoId: string; itemId: string | null; descricao: string; valor: number; data: string; mesAnterior: boolean }
interface ApelidoDto {
  id: string | null; descricao: string; nomeNoApp: string | null; categoria: string | null; tagId: string | null; ignorar: boolean;
}
interface AnaliseFaturaDto {
  banco: string;
  leituraGenerica: boolean;
  cartaoId: string;
  competencia: string;
  resumo: {
    totalLiquido: number; encontrado: number; possivel: number; pendente: number; faltaNosGrupos: number; pagamentosIgnorados: number;
    saldoDoMes: number; saldoComPendentes: number; diferenca: number | null;
  };
  compras: {
    linha: number; data: string; descricao: string; valor: number; parcelaAtual: number | null; totalParcelas: number | null;
    situacao: 'Encontrada' | 'Possivel' | 'Pendente' | 'Parcial'; motivo: string | null; correspondente: ReferenciaAppDto | null; vinculo: ApelidoDto | null;
  }[];
  estornos: {
    linha: number; descricao: string; valor: number; tipo: 'Anulacao' | 'AnulacaoSugerida' | 'Parcial' | 'SemCompra';
    descricaoDaCompra: string | null; valorDaCompra: number | null; sobra: number;
  }[];
  grupos: {
    lancamentoId: string; descricao: string; tipo: 'Consolidado' | 'Parcial';
    totalNoApp: number; totalNaFatura: number; diferenca: number; linhas: number[];
  }[];
  soNoApp: { lancamento: ReferenciaAppDto; possivelDuplicidade: boolean }[];
}

// ---------- Compras detectadas (atalho do iPhone) ----------

interface CompraDetectadaDto {
  id: string; loja: string; valor: number; data: string; hora: string; finalDoCartao: string;
  status: 'Pendente' | 'Incluida' | 'Descartada'; local: string | null; nomeDoCartao?: string | null;
}
interface ChaveDeCapturaDto { ativa: boolean; prefixo: string | null; criadaEm: string | null; ultimoUsoEm: string | null }

const DETECTED_FROM_API = { Pendente: 'pending', Incluida: 'included', Descartada: 'discarded' } as const;
const DETECTED_PATH: Record<DetectedStatus, string> = { pending: 'pendente', included: 'incluida', discarded: 'descartada' };

const toDetected = (c: CompraDetectadaDto): DetectedPurchase => ({
  id: c.id,
  store: c.loja,
  value: c.valor,
  date: c.data,
  time: c.hora,
  cardLast4: c.finalDoCartao,
  cardName: c.nomeDoCartao ?? undefined,
  place: c.local ?? undefined,
  status: DETECTED_FROM_API[c.status],
});

const toAccessKey = (c: ChaveDeAcessoDto): AccessKey => ({
  id: c.id,
  credential: c.credencial,
  device: c.aparelho,
  createdAt: c.criadaEm,
  lastUsedAt: c.ultimoUsoEm ?? undefined,
});

const toCaptureKey = (c: ChaveDeCapturaDto): CaptureKeyStatus => ({
  active: c.ativa,
  prefix: c.prefixo ?? undefined,
  createdAt: c.criadaEm ?? undefined,
  lastUsedAt: c.ultimoUsoEm ?? undefined,
});

const INVOICE_STATUS = { Encontrada: 'found', Possivel: 'possible', Pendente: 'pending', Parcial: 'partial' } as const;
const REFUND_KIND = { Anulacao: 'cancelled', AnulacaoSugerida: 'suggested', Parcial: 'partial', SemCompra: 'unmatched' } as const;

const toMatch = (r: ReferenciaAppDto) => ({ transactionId: r.lancamentoId, itemId: r.itemId ?? undefined, description: r.descricao, value: r.valor, date: r.data, previousMonth: r.mesAnterior });

const toLink = (a: ApelidoDto): InvoiceLink => ({
  id: a.id ?? undefined,
  description: a.descricao,
  appName: a.nomeNoApp ?? undefined,
  category: a.categoria ? CATEGORY_FROM_API[a.categoria] : undefined,
  tagId: a.tagId ?? undefined,
  ignore: a.ignorar,
});

const toInvoice = (a: AnaliseFaturaDto): InvoiceAnalysis => ({
  cardId: a.cartaoId,
  bank: a.banco,
  genericReading: a.leituraGenerica,
  monthKey: a.competencia,
  summary: {
    net: a.resumo.totalLiquido,
    found: a.resumo.encontrado,
    possible: a.resumo.possivel,
    pending: a.resumo.pendente,
    groupShortfall: a.resumo.faltaNosGrupos,
    ignoredPayments: a.resumo.pagamentosIgnorados,
    balance: a.resumo.saldoDoMes,
    balanceWithPending: a.resumo.saldoComPendentes,
    difference: a.resumo.diferenca ?? undefined,
  },
  purchases: a.compras.map(c => ({
    line: c.linha,
    date: c.data,
    description: c.descricao,
    value: c.valor,
    installment: c.totalParcelas ? `${c.parcelaAtual}/${c.totalParcelas}` : undefined,
    status: INVOICE_STATUS[c.situacao],
    reason: c.motivo ?? undefined,
    match: c.correspondente ? toMatch(c.correspondente) : undefined,
    link: c.vinculo ? toLink(c.vinculo) : undefined,
  })),
  refunds: a.estornos.map(e => ({
    line: e.linha,
    description: e.descricao,
    value: e.valor,
    kind: REFUND_KIND[e.tipo],
    purchaseDescription: e.descricaoDaCompra ?? undefined,
    purchaseValue: e.valorDaCompra ?? undefined,
    remaining: e.sobra,
  })),
  groups: a.grupos.map(g => ({
    id: g.lancamentoId,
    description: g.descricao,
    type: g.tipo === 'Parcial' ? 'partial' as const : 'consolidated' as const,
    appTotal: g.totalNoApp,
    invoiceTotal: g.totalNaFatura,
    difference: g.diferenca,
    lines: g.linhas,
  })),
  onlyInApp: a.soNoApp.map(s => ({ ...toMatch(s.lancamento), possibleDuplicate: s.possivelDuplicidade })),
});

const httpApi = {
  /** Usuário de teste, se a API estiver em modo demonstração (senão null) */
  getDemoCredentials: async (): Promise<{ email: string; password: string } | null> => {
    try {
      const info = await request<{ modoDemo: boolean; credenciaisDemo: { email: string; senha: string } | null }>('GET', '/info');
      return info.credenciaisDemo ? { email: info.credenciaisDemo.email, password: info.credenciaisDemo.senha } : null;
    } catch {
      return null;
    }
  },

  login: async (email: string, senha: string) =>
    toSession(await request<AuthResponse>('POST', '/auth/login', { email, senha })),

  /** Só administradores criam conta nova (403 para os demais); não muda a sessão de quem está criando. */
  register: async (nome: string, email: string, senha: string, isAdmin = false): Promise<ManagedUser> =>
    toManagedUser(await request<UsuarioAdminDto>('POST', '/auth/registrar', { nome, email, senha, administrador: isAdmin })),

  /** Tela Usuários (só administrador): contas cadastradas, sem senhas */
  listUsers: async () => (await request<UsuarioAdminDto[]>('GET', '/usuarios')).map(toManagedUser),

  /** Gera uma senha temporária aleatória; o texto só vem nesta resposta */
  resetUserPassword: async (id: string) =>
    (await request<{ senha: string }>('POST', `/usuarios/${id}/redefinir-senha`)).senha,

  /** Exclui a conta e todos os dados dela. Não há como desfazer. */
  deleteUser: (id: string) => request<void>('DELETE', `/usuarios/${id}`),

  /** Apaga o cookie httpOnly de sessão no servidor. */
  logout: () => request<void>('POST', '/auth/logout'),

  /** Troca a senha da sessão atual (400 se a atual estiver errada, a nova tiver menos de 8 caracteres ou for igual à atual) */
  alterarSenha: (senhaAtual: string, novaSenha: string) =>
    request<void>('PATCH', '/auth/senha', { senhaAtual, novaSenha }),

  /** Compara a fatura (CSV do Nubank ou do C6; PDF em Base64) com o mês e o anterior. Não grava nada. */
  analyzeInvoice: async (cardId: string, monthKey: string, file: InvoiceFile, informedTotal?: number, temporaryLinks: InvoiceLinkInput[] = []) =>
    toInvoice(await request<AnaliseFaturaDto>('POST', '/faturas/analisar', {
      cartaoId: cardId, competencia: monthKey, totalInformado: informedTotal ?? null,
      vinculosDaConferencia: temporaryLinks.map(l => ({ descricao: l.description, nomeNoApp: l.appName })),
      conteudo: file.isPdf ? null : file.content, pdf: file.isPdf ? file.content : null,
    })),

  /** Vínculos aprendidos pela conciliação */
  getInvoiceLinks: async () => (await request<ApelidoDto[]>('GET', '/apelidos')).map(toLink),

  saveInvoiceLink: async (link: InvoiceLinkInput) =>
    toLink(await request<ApelidoDto>('PUT', '/apelidos', {
      descricao: link.description, nomeNoApp: link.appName ?? null,
      categoria: link.category ? CATEGORY_TO_API[link.category] : null,
      tagId: link.tagId ?? null, ignorar: link.ignore ?? false,
    })),

  deleteInvoiceLink: (id: string) => request<void>('DELETE', `/apelidos/${id}`),

  /** Compras avisadas pelo atalho do iPhone: pendentes e as tratadas nos últimos 7 dias */
  getDetectedPurchases: async () => (await request<CompraDetectadaDto[]>('GET', '/compras-detectadas')).map(toDetected),

  /** Só muda o status do aviso; o lançamento é criado pelo fluxo normal de novo lançamento */
  setDetectedStatus: async (id: string, status: DetectedStatus) =>
    toDetected(await request<CompraDetectadaDto>('POST', `/compras-detectadas/${id}/${DETECTED_PATH[status]}`)),

  /** Local de um aviso pendente; null apaga */
  setDetectedPlace: async (id: string, place: string | null) =>
    toDetected(await request<CompraDetectadaDto>('PUT', `/compras-detectadas/${id}/local`, { local: place })),

  /** Entrar sem senha: aparelhos que entram com a biometria (a conversa com o aparelho fica em lib/passkey.ts) */
  getAccessKeys: async () => (await request<ChaveDeAcessoDto[]>('GET', '/chaves-de-acesso')).map(toAccessKey),

  /** Sem senha, a API só aceita logo depois de entrar */
  prepareAccessKey: async (password?: string) => {
    const { id, opcoes } = await request<PedidoDeChaveDeAcessoDto>('POST', '/chaves-de-acesso/opcoes', { senha: password });
    return { id, options: opcoes };
  },

  createAccessKey: async (id: string, response: unknown, device: string) =>
    toAccessKey(await request<ChaveDeAcessoDto>('POST', '/chaves-de-acesso', { id, resposta: response, aparelho: device })),

  removeAccessKey: (id: string) => request<void>('DELETE', `/chaves-de-acesso/${id}`),

  prepareAccessKeyLogin: async () => {
    const { id, opcoes } = await request<PedidoDeChaveDeAcessoDto>('POST', '/auth/chave-de-acesso/opcoes');
    return { id, options: opcoes };
  },

  loginWithAccessKey: async (id: string, response: unknown) =>
    toSession(await request<AuthResponse>('POST', '/auth/chave-de-acesso', { id, resposta: response })),

  getCaptureKey: async () => toCaptureKey(await request<ChaveDeCapturaDto>('GET', '/chave-de-captura')),

  /** Gera uma chave nova e revoga a anterior. O texto da chave só vem nesta resposta. */
  createCaptureKey: async () => {
    const created = await request<{ chave: string; status: ChaveDeCapturaDto }>('POST', '/chave-de-captura');
    return { key: created.chave, status: toCaptureKey(created.status) };
  },

  revokeCaptureKey: () => request<void>('DELETE', '/chave-de-captura'),

  /** Chave pública VAPID para a inscrição do navegador; chavePublica = null quando o servidor não tem push configurado */
  getPushPublicKey: () => request<{ chavePublica: string | null }>('GET', '/push/chave-publica'),

  /** Registra a inscrição deste aparelho para receber o aviso de compra detectada */
  subscribePush: (inscricao: { endpoint: string; chaveP256dh: string; chaveAuth: string }) =>
    request<void>('POST', '/push/inscricao', inscricao),

  unsubscribePush: (endpoint: string) =>
    request<void>('DELETE', `/push/inscricao?endpoint=${encodeURIComponent(endpoint)}`),

  getCards: async () => (await request<CartaoDto[]>('GET', '/cartoes')).map(toCard),

  createCard: async (card: Omit<CreditCard, 'id'>) =>
    toCard(await request<CartaoDto>('POST', '/cartoes', fromCard(card))),

  updateCard: async (id: string, card: Omit<CreditCard, 'id'>) =>
    toCard(await request<CartaoDto>('PUT', `/cartoes/${id}`, fromCard(card))),

  /** Guarda como o banco chama o cartão; se era de outro, passa para este. Devolve todos os cartões */
  identifyCard: async (id: string, identifier: string) =>
    (await request<CartaoDto[]>('PUT', `/cartoes/${id}/identificacoes`, { identificacao: identifier })).map(toCard),

  deleteCard: (id: string) => request<void>('DELETE', `/cartoes/${id}`),

  restoreCard: async (id: string) => toCard(await request<CartaoDto>('POST', `/cartoes/${id}/restaurar`)),

  /** Todas as tags, inclusive as excluídas (active = false), em ordem alfabética */
  getTags: async () => (await request<TagDto[]>('GET', '/tags')).map(toTag),

  /** Descrições já usadas com a tag de cada uma (da mais antiga para a mais recente) */
  getTagHistory: async () =>
    (await request<{ descricao: string; tagId: string }[]>('GET', '/tags/historico'))
      .map(u => ({ description: u.descricao, tagId: u.tagId })),

  createTag: async (name: string) => toTag(await request<TagDto>('POST', '/tags', { nome: name })),

  renameTag: async (id: string, name: string) => toTag(await request<TagDto>('PUT', `/tags/${id}`, { nome: name })),

  deleteTag: (id: string) => request<void>('DELETE', `/tags/${id}`),

  restoreTag: async (id: string) => toTag(await request<TagDto>('POST', `/tags/${id}/restaurar`)),

  getMonth: async (monthKey: string) => toMonth(await request<MesDto>('GET', `/meses/${monthKey}`)),

  updateMonth: async (monthKey: string, changes: MonthChanges) =>
    toMonth(await request<MesDto>('PATCH', `/meses/${monthKey}`, {
      salario: changes.salary ?? null,
      reservaDesejada: changes.targetReserve ?? null,
      percentualCompartilhado: changes.sharedPercent ?? null,
      saldoAnteriorInformado: changes.previousBalance ?? null,
      nota: changes.note ?? null,
    })),

  addTransaction: async (monthKey: string, category: Category, draft: TransactionDraft) =>
    toMonth(await request<MesDto>('POST', `/meses/${monthKey}/lancamentos`, { categoria: CATEGORY_TO_API[category], ...fromDraft(draft) })),

  /** category: só quando o lançamento muda de categoria */
  updateTransaction: async (monthKey: string, id: string, draft: TransactionDraft, category?: Category) =>
    toMonth(await request<MesDto>('PUT', `/meses/${monthKey}/lancamentos/${id}`, { ...fromDraft(draft), categoria: category && CATEGORY_TO_API[category] })),

  deleteTransaction: async (monthKey: string, id: string) =>
    toMonth(await request<MesDto>('DELETE', `/meses/${monthKey}/lancamentos/${id}`)),

  /** Esconde a categoria a partir deste mês (os lançamentos ficam salvos, mas param de contar) */
  hideCategory: async (monthKey: string, category: Category) =>
    toMonth(await request<MesDto>('PUT', `/meses/${monthKey}/categorias-ocultas/${CATEGORY_TO_API[category]}`)),

  /** Mostra a categoria de novo (volta a contar em todos os meses) */
  showCategory: async (monthKey: string, category: Category) =>
    toMonth(await request<MesDto>('DELETE', `/meses/${monthKey}/categorias-ocultas/${CATEGORY_TO_API[category]}`)),

  /** Apaga o que foi salvo neste mês: ele volta a ser derivado automaticamente do mês anterior */
  resetMonth: async (monthKey: string) => toMonth(await request<MesDto>('DELETE', `/meses/${monthKey}`)),

  /** Tendência, categoria que mais mudou, gasto por tag, maiores lançamentos, projeção e evolução por categoria */
  getInsights: async (monthKey: string) => toInsights(await request<InsightsDto>('GET', `/meses/${monthKey}/insights`)),

  getHistory: async (untilMonthKey: string, count = 6): Promise<HistoryPoint[]> =>
    (await request<HistoricoItemDto[]>('GET', `/historico?ate=${untilMonthKey}&quantidade=${count}`)).map(h => ({
      monthKey: h.competencia,
      income: h.entradas,
      expenses: h.gastos,
      balance: h.saldoFinal,
    })),

  /** Busca gastos de "from" até "to" (yyyy-MM, até 24 meses) pela descrição, item de grupo, tag ou valor */
  searchExpenses: async (term: string, from: string, to: string): Promise<SearchResult> =>
    toSearchResult(await request<BuscaResultadoDto>('GET', `/busca?termo=${encodeURIComponent(term)}&de=${from}&ate=${to}`)),

  /** available false = servidor sem a IA configurada: o "Pergunte ao app" fica escondido */
  getAskStatus: async (): Promise<AskStatus> => {
    const { disponivel, uso } = await request<{ disponivel: boolean; uso: { usadas: number; limite: number } }>('GET', '/perguntas');
    return { available: disponivel, usage: { used: uso.usadas, limit: uso.limite } };
  },

  /** A IA só transforma a pergunta em filtros; a busca e as somas são da API. "previous" continua o assunto. */
  ask: async (question: string, previous?: AskQuery): Promise<AskAnswer> => {
    const { entendida, filtros, resultado } = await request<PerguntaRespostaDto>('POST', '/perguntas', {
      pergunta: question,
      anterior: previous && {
        modo: ASK_MODE_TO_API[previous.mode],
        de: previous.from,
        ate: previous.to,
        termo: previous.term,
        categoria: previous.category && CATEGORY_TO_API[previous.category],
        cartaoId: previous.cardId,
      },
    }).catch(e => {
      throw e instanceof ApiError && e.status === 429 ? new ApiError(429, 'Muitas perguntas seguidas. Espere um minuto e tente de novo.') : e;
    });
    if (!entendida || !filtros || !resultado) return { kind: 'unknown' };
    return {
      kind: 'answer',
      query: {
        mode: ASK_MODE_FROM_API[filtros.modo],
        from: filtros.de,
        to: filtros.ate,
        term: filtros.termo,
        category: filtros.categoria ? CATEGORY_FROM_API[filtros.categoria] as CategoriaGasto : undefined,
        cardId: filtros.cartaoId ?? undefined,
        continued: filtros.continuacao || undefined,
        defaultPeriod: filtros.periodoPadrao || undefined,
      },
      result: toSearchResult(resultado),
    };
  },

  // Dividir gastos: uma pessoa por vez em cada direção
  getSharing: async () => toSharing(await request<CompartilhamentoDto>('GET', '/compartilhamento')),
  createInvite: async () => toSharing(await request<CompartilhamentoDto>('POST', '/compartilhamento/codigo')),
  cancelInvite: async () => toSharing(await request<CompartilhamentoDto>('DELETE', '/compartilhamento/codigo')),
  /** O que a pessoa vai passar a ver; não grava nada */
  previewInvite: async (code: string): Promise<InvitePreview> => {
    const p = await request<PreviaDoCompartilhamentoDto>('POST', '/compartilhamento/conferir', { codigo: code });
    return {
      name: p.nome, monthKey: p.competencia, percent: p.meuPercentual, total: p.total, mine: p.minhaParte,
      similar: p.parecidos.map(s => ({ description: s.descricao, value: s.valor })),
    };
  },
  acceptInvite: async (code: string) => toSharing(await request<CompartilhamentoDto>('POST', '/compartilhamento/aceitar', { codigo: code })),
  /** showing = os meus deixam de aparecer para a pessoa; seeing = deixo de ver os dela */
  stopSharing: async (side: 'showing' | 'seeing') =>
    toSharing(await request<CompartilhamentoDto>('DELETE', side === 'showing' ? '/compartilhamento/mostrando' : '/compartilhamento/vendo')),

  /** Mesmo formato do backup .json do front */
  exportBackup: () => request<unknown>('GET', '/backup'),

  /** Sem `replace`, a API recusa (409) se a conta já tiver dados */
  importBackup: (state: AppState, replace: boolean) =>
    request<ImportResult>('POST', `/backup?substituir=${replace}`, { app: 'portal-de-gastos', version: 1, data: state }),
};

export type PortalApi = typeof httpApi;

export const api: PortalApi = isMockApi
  ? createMockApi(() => mockToken, () => onUnauthorized?.())
  : httpApi;
