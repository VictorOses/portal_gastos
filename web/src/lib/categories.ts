import type { LucideIcon } from 'lucide-react';
import { CalendarClock, CreditCard, Zap, Users, ShoppingBag, ArrowDownToLine } from 'lucide-react';
import { Category } from '../types';

export interface CategoryConfig {
  label: string;
  /** Cor de destaque (bolinha da seção e do seletor de categoria) */
  dotClass: string;
  /** Ícone da categoria (no cabeçalho da seção, o nome também aparece em texto) */
  icon: LucideIcon;
  /** Cores do selo do ícone: fundo translúcido + texto claro, legível no tema escuro */
  tileClass: string;
  /** Campo de cartão no formulário */
  card: 'none' | 'optional' | 'required';
  /** Permite informar parcelas */
  installments: boolean;
  /** Permite "Repetir nos próximos meses" */
  recurring: boolean;
}

export const CATEGORIES: Record<Category, CategoryConfig> = {
  // Igual Compartilhados: só repete pro mês seguinte quando marcado (sem repetição automática)
  fixed: { label: 'Gastos Fixos', dotClass: 'bg-yellow-400', icon: CalendarClock, tileClass: 'bg-yellow-400/15 text-yellow-300', card: 'none', installments: false, recurring: true },
  credit: { label: 'Cartão de Crédito', dotClass: 'bg-purple-500', icon: CreditCard, tileClass: 'bg-purple-500/15 text-purple-300', card: 'required', installments: true, recurring: false },
  // Ciano, não azul: azul e o roxo do Cartão ficavam quase idênticos para daltônicos (deuteranopia)
  pix: { label: 'PIX', dotClass: 'bg-cyan-500', icon: Zap, tileClass: 'bg-cyan-500/15 text-cyan-300', card: 'none', installments: false, recurring: false },
  shared: { label: 'Compartilhados', dotClass: 'bg-pink-500', icon: Users, tileClass: 'bg-pink-500/15 text-pink-300', card: 'optional', installments: true, recurring: true },
  extra: { label: 'Extras (dia a dia)', dotClass: 'bg-orange-500', icon: ShoppingBag, tileClass: 'bg-orange-500/15 text-orange-300', card: 'optional', installments: false, recurring: false },
  income: { label: 'Entradas', dotClass: 'bg-emerald-500', icon: ArrowDownToLine, tileClass: 'bg-emerald-500/15 text-emerald-300', card: 'none', installments: false, recurring: false },
};

/** Ordem das seções na tela e no seletor do novo lançamento */
export const CATEGORY_ORDER: Category[] = ['fixed', 'credit', 'pix', 'shared', 'extra', 'income'];
