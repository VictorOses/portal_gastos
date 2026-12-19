import { api } from './api';

/** Estado do Web Push neste aparelho */
export interface EstadoPush {
  /** Navegador com Service Worker, Push API e Notification (no iPhone, só com o app na Tela de Início) */
  suportado: boolean;
  /** true/false = o servidor tem (ou não) as chaves VAPID; null = não foi possível verificar */
  disponivelNoServidor: boolean | null;
  /** Este aparelho já está inscrito */
  inscrito: boolean;
  permissao: NotificationPermission | null;
}

export type ResultadoInscricao = 'ativado' | 'indisponivel' | 'negado';

const suportaPush = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

/** A Push API exige a chave pública VAPID como Uint8Array; ela vem em base64 URL-safe */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const padrao = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const bruto = atob(padrao);
  const saida = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) saida[i] = bruto.charCodeAt(i);
  return saida;
}

async function obterInscricao(): Promise<PushSubscription | null> {
  const registro = await navigator.serviceWorker.getRegistration();
  return (await registro?.pushManager.getSubscription()) ?? null;
}

/** Registra o service worker (public/sw.js). Sem suporte ou falha, o app segue normalmente. */
export function registrarServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  } catch {
    // Contexto sem suporte: ignora em silêncio
  }
}

export async function carregarEstadoPush(): Promise<EstadoPush> {
  if (!suportaPush()) {
    return { suportado: false, disponivelNoServidor: null, inscrito: false, permissao: null };
  }

  const [inscrito, disponivelNoServidor] = await Promise.all([
    obterInscricao().then(i => i !== null).catch(() => false),
    api.getPushPublicKey().then(r => r.chavePublica !== null).catch(() => null),
  ]);

  return { suportado: true, disponivelNoServidor, inscrito, permissao: Notification.permission };
}

/** Pede permissão, cria a inscrição no navegador e a envia para a API */
export async function subscribeToPush(): Promise<ResultadoInscricao> {
  if (!suportaPush()) return 'indisponivel';

  const { chavePublica } = await api.getPushPublicKey();
  if (!chavePublica) return 'indisponivel';

  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return 'negado';

  const registro = await navigator.serviceWorker.getRegistration();
  if (!registro) throw new Error('O serviço de notificações não carregou. Recarregue a página e tente de novo.');

  const subscription = await registro.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(chavePublica),
  });

  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    await subscription.unsubscribe();
    throw new Error('O navegador não devolveu os dados da inscrição. Tente de novo.');
  }

  try {
    await api.subscribePush({ endpoint, chaveP256dh: keys.p256dh, chaveAuth: keys.auth });
  } catch (e) {
    // Não deixa uma inscrição órfã no navegador se o servidor não registrou
    await subscription.unsubscribe();
    throw e;
  }

  return 'ativado';
}

/** Remove a inscrição no servidor e no navegador */
export async function unsubscribeFromPush(): Promise<void> {
  if (!suportaPush()) return;
  const subscription = await obterInscricao();
  if (!subscription) return;
  await api.unsubscribePush(subscription.endpoint);
  await subscription.unsubscribe();
}
