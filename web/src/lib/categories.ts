import type { LucideIcon } from 'lucide-react';
import { CalendarClock, CreditCard, Zap, Users, ShoppingBag, ArrowDownToLine } from 'lucide-react';
import { Category } from '../types';

export interface CategoryConfig {
  label: string;
  /** Cor de destaque (bolinha da seção e do seletor de categoria) */
  dotClass: string;
  /** Ícone da categoria (no cabeçalho da seção, o nome também aparece em texto) */
  icon: LucideIcon;
  /** Cores do selo do ícone: fundo translúcido + ícone na mesma cor, legível nos dois temas */
  tileClass: string;
  /** Só o dia do mês importa (o gasto se repete): a tela pede e mostra "dia 10" em vez da data completa */
  dayOnly?: boolean;
  /** Lista separada por dia, em vez de repetir a data em cada linha */
  byDay?: boolean;
  /** Campo de cartão no formulário */
  card: 'none' | 'optional' | 'required';
  /** Permite informar parcelas */
  installments: boolean;
  /** Permite "Repetir nos próximos meses" */
  recurring: boolean;
}

export const CATEGORIES: Record<Category, CategoryConfig> = {
  // Igual Compartilhados: só repete pro mês seguinte quando marcado (sem repetição automática)
  fixed: { label: 'Gastos Fixos', dotClass: 'bg-cat-fixed', icon: CalendarClock, tileClass: 'bg-cat-fixed/15 text-cat-fixed', card: 'optional', installments: false, recurring: true, dayOnly: true },
  credit: { label: 'Cartão de Crédito', dotClass: 'bg-cat-credit', icon: CreditCard, tileClass: 'bg-cat-credit/15 text-cat-credit', card: 'required', installments: true, recurring: false, byDay: true },
  // Ciano, não azul: azul e o roxo do Cartão ficavam quase idênticos para daltônicos (deuteranopia)
  pix: { label: 'PIX', dotClass: 'bg-cat-pix', icon: Zap, tileClass: 'bg-cat-pix/15 text-cat-pix', card: 'none', installments: false, recurring: false, byDay: true },
  shared: { label: 'Compartilhados', dotClass: 'bg-cat-shared', icon: Users, tileClass: 'bg-cat-shared/15 text-cat-shared', card: 'optional', installments: true, recurring: true },
  extra: { label: 'Extras (dia a dia)', dotClass: 'bg-cat-extra', icon: ShoppingBag, tileClass: 'bg-cat-extra/15 text-cat-extra', card: 'optional', installments: false, recurring: false, byDay: true },
  income: { label: 'Entradas', dotClass: 'bg-cat-income', icon: ArrowDownToLine, tileClass: 'bg-cat-income/15 text-cat-income', card: 'none', installments: false, recurring: false },
};

/** Ordem das seções na tela e no seletor do novo lançamento */
export const CATEGORY_ORDER: Category[] = ['fixed', 'credit', 'pix', 'shared', 'extra', 'income'];
