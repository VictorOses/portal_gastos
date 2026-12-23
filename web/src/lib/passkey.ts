/**
 * Entrar com a biometria do aparelho (chave de acesso, ou "passkey"). O navegador só repassa: quem confere o rosto é o aparelho e
 * quem confere a assinatura é a API. Aqui ficam a conversa com o navegador e o que este aparelho lembra.
 */

const MARK_KEY = 'portal_gastos_entrar_sem_senha';
const INVITED_KEY = 'portal_gastos_convite_biometria';

/** O que este aparelho lembra de quem ativou, para a tela de entrada. Nada aqui é segredo nem permite entrar. */
export interface PasskeyMark {
  userId: string;
  /** Primeiro nome */
  name: string;
  /** Ausente quando o aparelho avisou que já tinha a chave, mas não disse qual */
  credential?: string;
}

export function readMark(): PasskeyMark | null {
  try {
    const mark = JSON.parse(localStorage.getItem(MARK_KEY) ?? 'null');
    return mark && typeof mark.userId === 'string' && typeof mark.name === 'string' ? mark : null;
  } catch {
    return null;
  }
}

export function saveMark(mark: PasskeyMark | null) {
  try {
    if (mark) localStorage.setItem(MARK_KEY, JSON.stringify(mark));
    else localStorage.removeItem(MARK_KEY);
  } catch { /* storage indisponível: a tela de entrada só não lembra do aparelho */ }
}

export function wasInvited(): boolean {
  try {
    return localStorage.getItem(INVITED_KEY) === '1';
  } catch {
    return true; // sem storage o convite voltaria a cada entrada
  }
}

export function markInvited() {
  try {
    localStorage.setItem(INVITED_KEY, '1');
  } catch { /* storage indisponível */ }
}

export interface DeviceInfo {
  /** Como aparece na lista de aparelhos */
  name: string;
  /** Nome da biometria, para os botões: "Entrar com …" */
  method: string;
}

export function describeDevice(userAgent: string, touchPoints: number): DeviceInfo {
  if (/iPhone/.test(userAgent)) return { name: 'iPhone', method: 'Face ID' };
  // O iPad se apresenta como Mac; a tela de toque denuncia
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return { name: 'iPad', method: 'biometria' };
  if (/Macintosh/.test(userAgent)) return { name: 'Mac', method: 'Touch ID' };
  if (/Android/.test(userAgent)) return { name: 'Android', method: 'biometria' };
  if (/Windows/.test(userAgent)) return { name: 'Computador', method: 'Windows Hello' };
  return { name: 'Computador', method: 'biometria' };
}

export const thisDevice = (): DeviceInfo => describeDevice(navigator.userAgent, navigator.maxTouchPoints);

/** O aparelho tem rosto, digital ou PIN configurado e o navegador deixa usar */
export async function isPasskeyAvailable(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function toBase64Url(data: ArrayBuffer): string {
  let text = '';
  for (const byte of new Uint8Array(data)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Pedido da API, no JSON do WebAuthn (bytes em base64url) */
export type PasskeyOptions = Record<string, unknown>;

type JsonDescriptor = { id: string; type: PublicKeyCredentialType; transports?: AuthenticatorTransport[] };
const toDescriptors = (list: unknown) =>
  ((list ?? []) as JsonDescriptor[]).map(d => ({ ...d, id: fromBase64Url(d.id) }));

/** O pedido foi cancelado, venceu ou o rosto não foi reconhecido: o navegador não diz qual dos três */
export class PasskeyDeclined extends Error {}
/** O aparelho já tem uma chave desta conta (por exemplo, sincronizada pelo iCloud) */
export class PasskeyAlreadyHere extends Error {}

function translate(error: unknown): never {
  const name = error instanceof Error ? error.name : '';
  if (name === 'InvalidStateError') throw new PasskeyAlreadyHere('Este aparelho já tem a chave desta conta.');
  if (name === 'NotAllowedError' || name === 'AbortError') throw new PasskeyDeclined('Não deu para confirmar que é você.');
  throw new Error('Este aparelho não conseguiu usar a biometria aqui.');
}

/** Cria a chave no aparelho e devolve a resposta no formato que a API confere */
export async function createPasskey(options: PasskeyOptions) {
  const user = options.user as { id: string; name: string; displayName: string };
  const credential = await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge as string),
      user: { ...user, id: fromBase64Url(user.id) },
      excludeCredentials: toDescriptors(options.excludeCredentials),
    } as unknown as PublicKeyCredentialCreationOptions,
  }).catch(translate) as PublicKeyCredential | null;
  if (!credential) throw new PasskeyDeclined('Não deu para confirmar que é você.');
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: {},
    response: { attestationObject: toBase64Url(response.attestationObject), clientDataJSON: toBase64Url(response.clientDataJSON) },
  };
}

/** Pede ao aparelho para assinar a entrada */
export async function signWithPasskey(options: PasskeyOptions) {
  const credential = await navigator.credentials.get({
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge as string),
      allowCredentials: toDescriptors(options.allowCredentials),
    } as unknown as PublicKeyCredentialRequestOptions,
  }).catch(translate) as PublicKeyCredential | null;
  if (!credential) throw new PasskeyDeclined('Não deu para confirmar que é você.');
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: {},
    response: {
      authenticatorData: toBase64Url(response.authenticatorData),
      clientDataJSON: toBase64Url(response.clientDataJSON),
      signature: toBase64Url(response.signature),
      userHandle: response.userHandle ? toBase64Url(response.userHandle) : null,
    },
  };
}
