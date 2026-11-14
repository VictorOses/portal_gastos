import { Category } from '../types';

export interface CategoryConfig {
  label: string;
  /** Cor de destaque (bolinha da seção e do seletor de categoria) */
  dotClass: string;
  /** Campo de cartão no formulário */
  card: 'none' | 'optional' | 'required';
  /** Permite informar parcelas */
  installments: boolean;
  /** Permite "Repetir nos próximos meses" */
  recurring: boolean;
}

export const CATEGORIES: Record<Category, CategoryConfig> = {
  // Igual Compartilhados: só repete pro mês seguinte quando marcado (sem repetição automática)
  fixed: { label: 'Gastos Fixos', dotClass: 'bg-yellow-400', card: 'none', installments: false, recurring: true },
  credit: { label: 'Cartão de Crédito', dotClass: 'bg-purple-500', card: 'required', installments: true, recurring: false },
  // Ciano, não azul: azul e o roxo do Cartão ficavam quase idênticos para daltônicos (deuteranopia)
  pix: { label: 'PIX', dotClass: 'bg-cyan-500', card: 'none', installments: false, recurring: false },
  shared: { label: 'Compartilhados', dotClass: 'bg-pink-500', card: 'optional', installments: true, recurring: true },
  extra: { label: 'Extras (dia a dia)', dotClass: 'bg-orange-500', card: 'optional', installments: false, recurring: false },
  income: { label: 'Entradas', dotClass: 'bg-emerald-500', card: 'none', installments: false, recurring: false },
};

/** Ordem das seções na tela e no seletor do novo lançamento */
export const CATEGORY_ORDER: Category[] = ['fixed', 'credit', 'pix', 'shared', 'extra', 'income'];
