import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

// Os bancos mandam a loja em maiúsculas
export function friendlyStore(store: string) {
  return store === store.toUpperCase() ? store.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()) : store;
}

// Aceita "1234.56" e "1234,56"
export function parseAmount(raw: string) {
  return parseFloat(raw.replace(',', '.'));
}
