/**
 * Aparência da miniatura do cartão, deduzida do nome que o usuário deu a ele. São cores aproximadas e o nome
 * do banco em texto comum, desenhados pelo app: nada de logotipos ou imagens oficiais.
 */
export type CardPattern = 'arc' | 'wave' | 'slash' | 'rings' | 'grid';

export interface CardBrand {
  /** Nome do banco reconhecido; ausente = não reconhecido */
  bank?: string;
  /** Texto escrito no cartão */
  label: string;
  /** Uma ou duas letras, para a miniatura pequena */
  short: string;
  background: string;
  color: string;
  pattern: CardPattern;
}

interface Bank {
  match: RegExp;
  bank: string;
  label?: string;
  short: string;
  /** Do canto de cima à esquerda até o de baixo à direita */
  colors: [string, string];
  /** Só quando o fundo é claro demais para letras brancas */
  color?: string;
  pattern: CardPattern;
}

/** O primeiro que casar vale: nomes mais específicos vêm antes. O nome já chega sem acentos e em minúsculas. */
const BANKS: Bank[] = [
  { match: /nubank|\bnu\b|roxinho/, bank: 'Nubank', label: 'nu', short: 'nu', colors: ['#9d2ee0', '#5b0a94'], pattern: 'arc' },
  { match: /\binter\b/, bank: 'Banco Inter', label: 'inter', short: 'in', colors: ['#f06a00', '#b84300'], pattern: 'slash' },
  { match: /\bc6\b/, bank: 'C6 Bank', label: 'C6', short: 'C6', colors: ['#48484e', '#0d0d0f'], pattern: 'grid' },
  { match: /itau|\biti\b|personnalite/, bank: 'Itaú', label: 'itaú', short: 'it', colors: ['#e06500', '#1f3a93'], pattern: 'arc' },
  { match: /santander/, bank: 'Santander', short: 'S', colors: ['#e3202a', '#94000a'], pattern: 'wave' },
  { match: /\bnext\b/, bank: 'next', short: 'nx', colors: ['#0b7d43', '#04331c'], pattern: 'slash' },
  { match: /bradesco|bradescard/, bank: 'Bradesco', label: 'bradesco', short: 'br', colors: ['#d8173c', '#7a0d5c'], pattern: 'rings' },
  { match: /\bcaixa\b/, bank: 'Caixa', label: 'CAIXA', short: 'CX', colors: ['#0a6ebd', '#023c70'], pattern: 'slash' },
  { match: /banco do brasil|\bbb\b|ourocard/, bank: 'Banco do Brasil', label: 'BB', short: 'BB', colors: ['#ffe135', '#efbd00'], color: '#10357a', pattern: 'grid' },
  { match: /mercado ?(pago|livre)|\bmp\b/, bank: 'Mercado Pago', short: 'mp', colors: ['#0083c4', '#134a8e'], pattern: 'wave' },
  { match: /picpay/, bank: 'PicPay', short: 'pp', colors: ['#12853f', '#07512a'], pattern: 'rings' },
  { match: /\bneon\b/, bank: 'Neon', label: 'neon', short: 'ne', colors: ['#0780a6', '#0a3d8f'], pattern: 'wave' },
  { match: /\bbtg\b/, bank: 'BTG Pactual', label: 'BTG', short: 'BT', colors: ['#1b4b8f', '#04142e'], pattern: 'slash' },
  { match: /\bxp\b/, bank: 'XP', short: 'XP', colors: ['#3d3d3d', '#050505'], pattern: 'slash' },
  { match: /\brico\b/, bank: 'Rico', label: 'rico', short: 'ri', colors: ['#d94a0a', '#7d2300'], pattern: 'rings' },
  { match: /\bwill\b/, bank: 'Will Bank', label: 'will', short: 'wi', colors: ['#ffe24a', '#f7c600'], color: '#27230a', pattern: 'arc' },
  { match: /pagbank|pagseguro/, bank: 'PagBank', short: 'PB', colors: ['#17803f', '#0b4d3a'], pattern: 'wave' },
  { match: /sicredi/, bank: 'Sicredi', short: 'si', colors: ['#2f7d17', '#14450a'], pattern: 'rings' },
  { match: /sicoob/, bank: 'Sicoob', short: 'sc', colors: ['#007a72', '#00363d'], pattern: 'grid' },
  { match: /\bcresol\b/, bank: 'Cresol', short: 'cr', colors: ['#c55200', '#0b5e36'], pattern: 'wave' },
  { match: /unicred/, bank: 'Unicred', short: 'un', colors: ['#157347', '#083a23'], pattern: 'slash' },
  { match: /\bdigio\b/, bank: 'Digio', label: 'digio', short: 'di', colors: ['#1d3f8f', '#07153a'], pattern: 'arc' },
  { match: /banco original|^original\b/, bank: 'Banco Original', label: 'original', short: 'or', colors: ['#157a3c', '#073d1c'], pattern: 'arc' },
  { match: /\bpan\b/, bank: 'Banco Pan', label: 'PAN', short: 'PA', colors: ['#0077b8', '#003a66'], pattern: 'rings' },
  { match: /\bporto\b/, bank: 'Porto', label: 'porto', short: 'po', colors: ['#1465d8', '#07317a'], pattern: 'wave' },
  { match: /banrisul/, bank: 'Banrisul', short: 'bn', colors: ['#1161ad', '#052f5c'], pattern: 'grid' },
  { match: /\bbrb\b/, bank: 'BRB', short: 'BRB', colors: ['#0f68b0', '#0b2e5c'], pattern: 'arc' },
  { match: /\bsafra\b/, bank: 'Safra', short: 'Sf', colors: ['#24304f', '#0a1022'], pattern: 'rings' },
  { match: /\bbmg\b/, bank: 'BMG', short: 'bm', colors: ['#cc4f00', '#8a2c00'], pattern: 'grid' },
  { match: /\bbv\b|votorantim/, bank: 'BV', label: 'BV', short: 'bv', colors: ['#2536b8', '#101a66'], pattern: 'arc' },
  { match: /daycoval/, bank: 'Daycoval', short: 'dy', colors: ['#14508c', '#062442'], pattern: 'slash' },
  { match: /agibank/, bank: 'Agibank', short: 'ag', colors: ['#0b66d6', '#04306b'], pattern: 'rings' },
  { match: /mercantil/, bank: 'Mercantil', short: 'me', colors: ['#1a4fa3', '#0a2450'], pattern: 'grid' },
  { match: /magalu|magazine luiza|luizacred/, bank: 'Magalu', short: 'ma', colors: ['#0a6fe0', '#0a3a99'], pattern: 'rings' },
  { match: /carrefour/, bank: 'Carrefour', short: 'ca', colors: ['#12509e', '#0a2a57'], pattern: 'arc' },
  { match: /riachuelo|midway/, bank: 'Riachuelo', short: 'rc', colors: ['#3a3a3a', '#111111'], pattern: 'wave' },
  { match: /\brenner\b/, bank: 'Renner', short: 'rn', colors: ['#c8102e', '#6e0718'], pattern: 'slash' },
  { match: /casas bahia/, bank: 'Casas Bahia', label: 'Bahia', short: 'cb', colors: ['#0a51a8', '#a8122a'], pattern: 'slash' },
  { match: /\bamazon\b/, bank: 'Amazon', label: 'amazon', short: 'am', colors: ['#26364a', '#0c1420'], pattern: 'wave' },
  { match: /recargapay/, bank: 'RecargaPay', short: 'rp', colors: ['#0f6fd1', '#0a2f70'], pattern: 'rings' },
  { match: /\b99 ?(pay|cartao|card)?\b/, bank: '99Pay', label: '99', short: '99', colors: ['#ffe600', '#f5bd00'], color: '#1c1c1c', pattern: 'slash' },
];

/** Versões pretas: mantêm a cor do banco só no canto, para diferenciar dois cartões do mesmo banco */
const DARK = /\bblack\b|\bpreto\b|\binfinite\b|ultravioleta|\bcarbon\b/;
const NEUTRAL: [string, string] = ['#64748b', '#334155'];
const PATTERNS: CardPattern[] = ['arc', 'wave', 'slash', 'rings', 'grid'];

const gradient = (from: string, to: string) => `linear-gradient(135deg, ${from}, ${to})`;

export function cardBrand(name: string): CardBrand {
  const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const found = BANKS.find(b => b.match.test(normalized));
  if (found) {
    const dark = DARK.test(normalized);
    return {
      bank: found.bank,
      label: found.label ?? found.bank,
      short: found.short,
      background: dark ? `linear-gradient(135deg, #2b2b30, #0b0b0d 62%, ${found.colors[0]})` : gradient(...found.colors),
      color: dark ? '#fff' : found.color ?? '#fff',
      pattern: found.pattern,
    };
  }

  // Banco não reconhecido: cor neutra com as iniciais; o desenho varia com o nome, para dois deles não ficarem iguais
  const initials = name.trim().split(/\s+/).filter(w => !/^(d[aeo]s?|e)$/i.test(w)).slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase();
  const sum = [...normalized].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return { label: initials, short: initials, background: gradient(...NEUTRAL), color: '#fff', pattern: PATTERNS[sum % PATTERNS.length] };
}
