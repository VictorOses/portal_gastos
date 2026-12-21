/**
 * Aparência da miniatura do cartão, deduzida do nome que o usuário deu a ele. São cores aproximadas e o nome
 * do banco em texto comum, desenhados pelo app: nada de logotipos ou imagens oficiais.
 */
export interface CardBrand {
  label: string;
  background: string;
  color: string;
}

const BRANDS: [RegExp, string, string, string, string?][] = [
  [/nubank|\bnu\b|roxinho/, 'nu', '#9d2ee0', '#6a0dad'],
  [/\binter\b/, 'inter', '#ff8a1f', '#e85d00'],
  [/\bc6\b/, 'C6', '#3a3a3f', '#0d0d0f'],
  [/itau/, 'itaú', '#f57c00', '#1f3a93'],
  [/santander/, 'Santander', '#f0262d', '#a80008'],
  [/bradesco/, 'bradesco', '#e1173f', '#8e0f4f'],
  [/caixa/, 'CAIXA', '#0a72c4', '#034a87'],
  [/banco do brasil|\bbb\b|ourocard/, 'BB', '#ffe135', '#f2c200', '#10357a'],
  [/mercado ?pago/, 'mp', '#27c1f5', '#0080c9'],
  [/picpay/, 'PicPay', '#21c25e', '#0e8a3f'],
];

const gradient = (from: string, to: string) => `linear-gradient(135deg, ${from}, ${to})`;

export function cardBrand(name: string): CardBrand {
  const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const brand = BRANDS.find(([pattern]) => pattern.test(normalized));
  if (brand) return { label: brand[1], background: gradient(brand[2], brand[3]), color: brand[4] ?? '#fff' };

  // Banco não reconhecido: cor neutra com as iniciais
  const initials = name.trim().split(/\s+/).slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase();
  return { label: initials, background: gradient('#64748b', '#334155'), color: '#fff' };
}
