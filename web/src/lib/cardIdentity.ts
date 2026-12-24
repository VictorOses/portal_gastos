import { CreditCard, DetectedPurchase } from '../types';

/** Limites iguais aos da API (IdentificacaoDeCartao) */
export const IDENTIFIER_MAX = 60;
export const IDENTIFIERS_PER_CARD = 10;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Sem acentos nem maiúsculas: o mesmo nome escrito de outro jeito é o mesmo cartão */
export const identifierKey = (text: string) => clean(text.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase());

/** Mensagem de erro, ou null se o texto serve para reconhecer um cartão */
export function identifierError(text: string): string | null {
  const value = clean(text);
  if (!value) return 'Informe o final ou o nome do cartão.';
  if (value.length > IDENTIFIER_MAX) return `A identificação do cartão deve ter até ${IDENTIFIER_MAX} caracteres.`;
  if (value.replace(/\D/g, '').length > 4) return 'Informe só os 4 últimos números do cartão, nunca o número completo.';
  if (/^\d+$/.test(value) && value.length !== 4) return 'O final do cartão deve ter 4 números.';
  return null;
}

/** Acrescenta sem repetir */
export const withIdentifier = (list: string[], text: string) =>
  (list.some(i => identifierKey(i) === identifierKey(text)) ? list : [...list, clean(text)]);

type Noticed = Pick<DetectedPurchase, 'cardLast4' | 'cardName'>;

/** Como o banco chamou o cartão no aviso; vazio = não informou */
export const identifierOf = (purchase: Noticed) => purchase.cardLast4 || purchase.cardName || '';

export function cardOfIdentifier(cards: CreditCard[], identifier: string) {
  const key = identifierKey(identifier);
  return key ? cards.find(c => c.identifiers?.some(i => identifierKey(i) === key)) : undefined;
}

export const askCardLabel = (purchase: Noticed) => {
  if (purchase.cardLast4) return `Final ${purchase.cardLast4}: qual é o cartão?`;
  return purchase.cardName ? `“${purchase.cardName}”: qual é o cartão?` : 'Em qual cartão?';
};
