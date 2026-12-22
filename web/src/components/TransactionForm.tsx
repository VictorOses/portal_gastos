import React, { useEffect, useId, useState } from 'react';
import { AlertCircle, ChevronDown, Plus, Loader2, Layers, Repeat, Tag as TagIcon, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { cn, formatCurrency, parseAmount } from '../lib/utils';
import { dayOf, lastDayOfMonth } from '../lib/finance';
import { CATEGORIES } from '../lib/categories';
import { api } from '../lib/api';
import { suggestTag, TagUse } from '../lib/tagSuggestion';
import { Category, Transaction, TransactionDraft, CreditCard, Tag } from '../types';
import { CardThumb } from './CardThumb';
import { TagPicker } from './TagPicker';
import { CurrencyInput } from './CurrencyInput';
import { DayInput } from './DayInput';

interface TransactionFormProps {
  category: Category;
  monthKey: string;
  cards: CreditCard[];
  tags: Tag[];
  /** Cria uma tag na hora (null se deu erro, já avisado) */
  onCreateTag: (name: string) => Promise<Tag | null>;
  /** Registro sendo editado; ausente = novo registro */
  transaction?: Transaction;
  /** Valores sugeridos num registro novo (ex.: compra detectada pelo atalho do iPhone) */
  initial?: Partial<TransactionDraft>;
  /** Resolve true quando salvou; quem chama decide o que fazer depois */
  onSubmit: (draft: TransactionDraft) => Promise<boolean>;
  onCancel: () => void;
  className?: string;
}

interface ItemRow {
  key: string;
  description: string;
  value: string;
  date: string; // yyyy-MM-dd
  /** '' = vale a tag do grupo */
  tagId: string;
  /** '' = vale o cartão do grupo */
  cardId: string;
}

interface FormState {
  description: string;
  value: string;
  date: string; // yyyy-MM-dd
  cardId: string;
  currentInstallment: string;
  totalInstallments: string;
  /** Lançamento agrupado: o valor é a soma dos itens */
  grouped: boolean;
  items: ItemRow[];
  /** Copiar para os próximos meses (só nas categorias que permitem) */
  recurring: boolean;
  /** '' = sem tag */
  tagId: string;
}

const inputClass = "w-full min-h-[44px] bg-canvas border border-edge rounded-xl px-3 py-2 text-sm placeholder:text-muted focus:outline-none focus:border-accent";
const labelClass = "block text-xs font-semibold text-soft mb-1.5";

const defaultDate = (monthKey: string) => {
  const today = new Date();
  return format(today, 'yyyy-MM') === monthKey ? format(today, 'yyyy-MM-dd') : `${monthKey}-01`;
};

const newRowKey = () => crypto.randomUUID();

const sumItems = (rows: ItemRow[]) =>
  rows.reduce((acc, r) => acc + (parseAmount(r.value) || 0), 0);

const initialState = (monthKey: string, transaction?: Transaction, initial?: Partial<TransactionDraft>): FormState => transaction
  ? {
    description: transaction.description,
    value: String(transaction.value),
    date: transaction.date.startsWith(monthKey) ? transaction.date : `${monthKey}-01`,
    cardId: transaction.cardId ?? '',
    currentInstallment: transaction.currentInstallment ? String(transaction.currentInstallment) : '',
    totalInstallments: transaction.totalInstallments ? String(transaction.totalInstallments) : '',
    grouped: !!transaction.items?.length,
    items: (transaction.items ?? []).map(i => ({
      key: i.id, description: i.description, value: String(i.value), date: i.date, tagId: i.tagId ?? '', cardId: i.cardId ?? '',
    })),
    recurring: !!transaction.recurring,
    tagId: transaction.tagId ?? '',
  }
  : {
    description: initial?.description ?? '',
    value: initial?.value ? String(initial.value) : '',
    date: initial?.date?.startsWith(monthKey) ? initial.date : defaultDate(monthKey),
    cardId: initial?.cardId ?? '',
    currentInstallment: '', totalInstallments: '', grouped: false, items: [], recurring: false, tagId: initial?.tagId ?? '',
  };

/** Formulário de lançamento (novo ou edição). Os campos mudam conforme a categoria. */
export function TransactionForm({ category, monthKey, cards, tags, onCreateTag, transaction, initial, onSubmit, onCancel, className }: TransactionFormProps) {
  const fieldId = useId();
  const config = CATEGORIES[category];
  const showCard = config.card !== 'none';
  const cardRequired = config.card === 'required';
  const defaultCard = cardRequired ? cards[0]?.id || '' : '';
  const dateMin = `${monthKey}-01`;
  const dateMax = `${monthKey}-${String(lastDayOfMonth(monthKey)).padStart(2, '0')}`;
  const isNew = !transaction;

  const [form, setForm] = useState<FormState>(() => initialState(monthKey, transaction, initial));
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // Item recém-adicionado no formulário recebe o foco
  const [focusRowKey, setFocusRowKey] = useState<string | null>(null);
  // Um item aberto por vez; os outros ficam resumidos em uma linha
  const [openRowKey, setOpenRowKey] = useState<string | null>(null);

  // Sugestão de tag: só em registro novo e enquanto o usuário não escolher (a tag de um vínculo já conta como escolha)
  const [tagChosen, setTagChosen] = useState(!isNew || !!initial?.tagId);
  const [tagHistory, setTagHistory] = useState<TagUse[]>([]);
  useEffect(() => {
    if (!isNew) return;
    let cancelled = false;
    // Sem o histórico, a sugestão segue só pelas palavras conhecidas
    api.getTagHistory().then(h => !cancelled && setTagHistory(h)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isNew]);
  const suggestion = tagChosen ? null : suggestTag(form.description, tagHistory, tags);
  const tagId = tagChosen ? form.tagId : suggestion?.tagId ?? '';

  // Se o cartão escolhido não existe (excluído ou categoria trocada), vale o padrão
  const selectedCard = cards.some(c => c.id === form.cardId) ? form.cardId : defaultCard;

  const updateField = (field: keyof Omit<FormState, 'grouped' | 'items' | 'recurring'>, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setError('');
  };

  const setGrouped = (grouped: boolean) => {
    if (grouped) {
      // Começa com um item usando o valor que já estava digitado
      const groupItems = form.items.length > 0
        ? form.items
        : [{ key: newRowKey(), description: '', value: form.value, date: form.date, tagId: '', cardId: '' }];
      setFocusRowKey(groupItems[0].key);
      setOpenRowKey(groupItems[0].key);
      setForm({ ...form, grouped, items: groupItems, currentInstallment: '', totalInstallments: '' });
    } else {
      // Voltando a ser simples: mantém o total como valor
      const totalValue = sumItems(form.items);
      setForm({ ...form, grouped, value: totalValue > 0 ? String(Math.round(totalValue * 100) / 100) : form.value });
    }
    setError('');
  };

  const addItemRow = () => {
    const key = newRowKey();
    setForm(prev => {
      // Nos fixos o dia costuma ser o mesmo do item anterior
      const date = (config.dayOnly && prev.items[prev.items.length - 1]?.date) || prev.date;
      return { ...prev, items: [...prev.items, { key, description: '', value: '', date, tagId: '', cardId: '' }] };
    });
    setFocusRowKey(key);
    setOpenRowKey(key);
    setError('');
  };

  const updateItemRow = (key: string, field: keyof Omit<ItemRow, 'key'>, value: string) => {
    setForm(prev => ({ ...prev, items: prev.items.map(r => (r.key === key ? { ...r, [field]: value } : r)) }));
    setError('');
  };

  const removeItemRow = (key: string) => {
    setForm(prev => ({ ...prev, items: prev.items.filter(r => r.key !== key) }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cardId = showCard ? selectedCard : '';
    const withInstallments = config.installments && !form.grouped;
    const current = withInstallments && form.currentInstallment ? parseInt(form.currentInstallment) : undefined;
    const totalInst = withInstallments && form.totalInstallments ? parseInt(form.totalInstallments) : undefined;

    if (!form.description.trim()) return setError('Informe uma descrição.');
    if (cardRequired && !cardId) return setError('Cadastre um cartão antes de lançar gastos no crédito.');

    let value: number;
    let date: string;
    let draftItems: TransactionDraft['items'];
    if (form.grouped) {
      if (form.items.length === 0) return setError('Adicione pelo menos um item ao grupo.');
      for (const [index, row] of form.items.entries()) {
        const label = row.description.trim() || `${index + 1}º item`;
        // Abre o item com problema, que pode estar resumido
        const fail = (message: string) => {
          setOpenRowKey(row.key);
          setError(message);
        };
        if (!row.description.trim()) return fail(`Informe a descrição do ${index + 1}º item.`);
        const rowValue = parseAmount(row.value);
        if (isNaN(rowValue) || rowValue <= 0) return fail(`Informe um valor maior que zero para "${label}".`);
        if (config.dayOnly && !row.date) return fail(`Informe o dia de "${label}", de 1 a 31.`);
        if (!row.date.startsWith(monthKey)) return fail(`A data de "${label}" precisa estar dentro do mês selecionado.`);
      }
      draftItems = form.items.map(r => ({
        description: r.description.trim(), value: parseAmount(r.value), date: r.date, tagId: r.tagId || undefined,
        cardId: (showCard && r.cardId) || undefined,
      }));
      value = Math.round(sumItems(form.items) * 100) / 100;
      // Sem campo de data próprio para o grupo: usa a data mais recente entre os itens
      date = form.items.reduce((latest, r) => (r.date > latest ? r.date : latest), form.items[0].date);
    } else {
      if (config.dayOnly && !form.date) return setError('Informe o dia, de 1 a 31.');
      if (!form.date.startsWith(monthKey)) return setError('A data precisa estar dentro do mês selecionado.');
      value = parseAmount(form.value);
      if (isNaN(value) || value <= 0) return setError('Informe um valor maior que zero.');
      if (!!current !== !!totalInst) return setError('Preencha a parcela atual e o total de parcelas.');
      if (current && totalInst && (current < 1 || current > totalInst)) {
        return setError('A parcela atual deve estar entre 1 e o total.');
      }
      if (current && totalInst && !cardId) return setError('Escolha um cartão para parcelar esse gasto.');
      date = form.date;
    }

    const draft: TransactionDraft = {
      description: form.description.trim(),
      value,
      date,
      cardId: cardId || undefined,
      totalInstallments: totalInst,
      currentInstallment: current,
      items: draftItems,
      recurring: config.recurring ? form.recurring : undefined,
      tagId: tagId || undefined,
    };

    setIsSaving(true);
    // Ao salvar, quem chama fecha o formulário; em caso de erro (já avisado), ele fica com o que foi digitado
    await onSubmit(draft);
    setIsSaving(false);
  };

  /** Interruptor liga/desliga acessível (checkbox com role="switch") */
  const renderSwitch = (label: React.ReactNode, checked: boolean, onChange: (checked: boolean) => void) => (
    <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer select-none">
      <span className="flex items-center gap-2 text-sm text-soft">{label}</span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "relative w-10 h-6 rounded-full transition-colors shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-accent",
          checked ? "bg-accent-solid" : "bg-edge"
        )}
      >
        <span className={cn(
          "absolute top-1 left-1 w-4 h-4 rounded-full transition-transform",
          checked ? "translate-x-4 bg-on-accent" : "bg-white"
        )} />
      </span>
    </label>
  );

  /** Linha resumida do item; tocar abre (ou fecha) os campos dele */
  const renderItemSummary = (row: ItemRow, index: number) => {
    const isOpen = row.key === openRowKey;
    // Só o que é próprio do item: o que vem do grupo já está logo acima
    const card = showCard && row.cardId ? cards.find(c => c.id === row.cardId)?.name ?? 'Cartão removido' : '';
    const tag = tags.find(t => t.id === row.tagId)?.name;
    return (
      <button
        type="button"
        onClick={() => setOpenRowKey(isOpen ? null : row.key)}
        aria-expanded={isOpen}
        aria-controls={`${fieldId}-${row.key}`}
        className="w-full min-h-[52px] flex items-center gap-2 px-3 py-2 text-left rounded-xl hover:bg-ink/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
      >
        <span className="flex-1 min-w-0">
          <span className={cn("block text-sm font-medium truncate", !row.description.trim() && "text-muted")}>
            {row.description.trim() || `${index + 1}º item`}
          </span>
          <span className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-muted">
            {row.date && (
              <span className="tabular-nums">{config.dayOnly ? `dia ${dayOf(row.date)}` : `${row.date.slice(8)}/${row.date.slice(5, 7)}`}</span>
            )}
            {card && <span className="inline-flex items-center gap-1.5"><CardThumb name={card} size="sm" />{card}</span>}
            {tag && <span className="inline-flex items-center gap-1"><TagIcon className="w-3 h-3" aria-hidden="true" />{tag}</span>}
          </span>
        </span>
        <span className="text-sm font-bold tabular-nums shrink-0">{formatCurrency(parseAmount(row.value) || 0)}</span>
        <ChevronDown className={cn("w-4 h-4 shrink-0 text-muted transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
      </button>
    );
  };

  const renderItemFields = (row: ItemRow, index: number) => {
    const rowId = `${fieldId}-${row.key}`;
    return (
      <div id={rowId} role="group" aria-label={`Campos do ${index + 1}º item`} className="px-3 pb-3 pt-1 space-y-3">
        <div>
          <label htmlFor={`${rowId}-desc`} className={labelClass}>Descrição</label>
          <input
            id={`${rowId}-desc`}
            autoFocus={row.key === focusRowKey}
            placeholder="Ex.: Casa → trabalho"
            className={inputClass}
            value={row.description}
            onChange={e => updateItemRow(row.key, 'description', e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${rowId}-value`} className={labelClass}>Valor (R$)</label>
            <CurrencyInput
              id={`${rowId}-value`}
              placeholder="R$ 0,00"
              className={inputClass}
              value={row.value}
              onChange={v => updateItemRow(row.key, 'value', v)}
            />
          </div>
          <div>
            <label htmlFor={`${rowId}-date`} className={labelClass}>{config.dayOnly ? 'Dia' : 'Data'}</label>
            {config.dayOnly ? (
              <DayInput id={`${rowId}-date`} monthKey={monthKey} className={inputClass} value={row.date} onChange={date => updateItemRow(row.key, 'date', date)} />
            ) : (
              <input
                id={`${rowId}-date`}
                type="date"
                min={dateMin}
                max={dateMax}
                className={inputClass}
                value={row.date}
                onChange={e => updateItemRow(row.key, 'date', e.target.value)}
              />
            )}
          </div>
        </div>
        <TagPicker
          tags={tags}
          value={row.tagId}
          onChange={tagId => updateItemRow(row.key, 'tagId', tagId)}
          onCreate={onCreateTag}
          emptyLabel="Do grupo"
        />
        {showCard && (
          <div>
            <label htmlFor={`${rowId}-card`} className={labelClass}>Cartão</label>
            <select
              id={`${rowId}-card`}
              className={inputClass}
              value={row.cardId}
              onChange={e => updateItemRow(row.key, 'cardId', e.target.value)}
            >
              <option value="">Do grupo</option>
              {row.cardId && !cards.some(c => c.id === row.cardId) && <option value={row.cardId}>Cartão removido</option>}
              {cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <button
            type="button"
            onClick={() => removeItemRow(row.key)}
            className="min-h-[44px] px-2 flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-bad rounded-xl transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Remover item
          </button>
          <button
            type="button"
            onClick={() => setOpenRowKey(null)}
            className="min-h-[44px] px-3 text-sm font-bold text-accent hover:text-ink rounded-xl transition-colors"
          >
            Pronto
          </button>
        </div>
      </div>
    );
  };

  const renderItemsEditor = () => (
    <fieldset className="space-y-2">
      <legend className={labelClass}>Itens do grupo</legend>
      <ul className="space-y-2">
        {form.items.map((row, index) => (
          <li key={row.key} className={cn("border rounded-xl", row.key === openRowKey ? "bg-raised border-edge" : "border-line")}>
            {renderItemSummary(row, index)}
            {row.key === openRowKey && renderItemFields(row, index)}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={addItemRow}
        className="w-full min-h-[44px] border border-dashed border-edge rounded-xl text-muted hover:text-ink hover:border-accent transition-colors flex items-center justify-center gap-2 text-xs font-medium"
      >
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        Adicionar item
      </button>
      <p className="flex justify-between text-sm" aria-live="polite">
        <span className="text-muted">
          Total do grupo ({form.items.length} {form.items.length === 1 ? 'item' : 'itens'})
        </span>
        <strong>{formatCurrency(sumItems(form.items))}</strong>
      </p>
    </fieldset>
  );

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={e => e.key === 'Escape' && onCancel()}
      noValidate
      aria-label={isNew ? `Novo registro em ${config.label}` : `Editar registro em ${config.label}`}
      className={cn("space-y-3", className)}
    >
      <div>
        <label htmlFor={`${fieldId}-desc`} className={labelClass}>Descrição</label>
        <input
          id={`${fieldId}-desc`}
          autoFocus
          placeholder={form.grouped ? 'Ex.: Uber' : 'Ex.: Mercado'}
          className={inputClass}
          value={form.description}
          onChange={e => updateField('description', e.target.value)}
        />
      </div>

      {renderSwitch(
        <><Layers className="w-4 h-4 text-muted" aria-hidden="true" />Agrupar vários itens nesta linha</>,
        form.grouped,
        setGrouped,
      )}

      {!form.grouped && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${fieldId}-val`} className={labelClass}>Valor (R$)</label>
            <CurrencyInput
              id={`${fieldId}-val`}
              placeholder="R$ 0,00"
              className={inputClass}
              value={form.value}
              onChange={v => updateField('value', v)}
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-date`} className={labelClass}>{config.dayOnly ? 'Dia' : 'Data'}</label>
            {config.dayOnly ? (
              <DayInput id={`${fieldId}-date`} monthKey={monthKey} className={inputClass} value={form.date} onChange={date => updateField('date', date)} />
            ) : (
              <input
                id={`${fieldId}-date`}
                type="date"
                min={dateMin}
                max={dateMax}
                className={inputClass}
                value={form.date}
                onChange={e => updateField('date', e.target.value)}
              />
            )}
          </div>
        </div>
      )}

      <div>
        <TagPicker
          label={form.grouped ? 'Tag do grupo' : 'Tag'}
          tags={tags}
          value={tagId}
          onChange={chosen => {
            setTagChosen(true);
            setForm(prev => ({ ...prev, tagId: chosen }));
          }}
          onCreate={onCreateTag}
        />
        <p role="status" className="text-xs text-muted mt-1.5 empty:mt-0">
          {suggestion && (
            <>
              <span className="mr-1.5 rounded px-1.5 py-0.5 font-bold bg-warn/15 text-warn">sugerida</span>
              {suggestion.reason}
            </>
          )}
        </p>
      </div>

      {showCard && (
        <div>
          <label htmlFor={`${fieldId}-card`} className={labelClass}>{form.grouped ? 'Cartão do grupo' : 'Cartão'}</label>
          <select
            id={`${fieldId}-card`}
            className={inputClass}
            value={selectedCard}
            onChange={e => updateField('cardId', e.target.value)}
          >
            {!cardRequired && <option value="">Sem cartão</option>}
            {cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      {form.grouped && (
        <p className="text-xs text-muted mt-1.5">{showCard ? 'Valem' : 'Vale'} para todos os itens, menos os que tiverem {showCard ? 'os seus' : 'a sua'}.</p>
      )}

      {form.grouped && renderItemsEditor()}

      {config.recurring && (
        <div className="space-y-1">
          {renderSwitch(
            <><Repeat className="w-4 h-4 text-muted" aria-hidden="true" />Repetir nos próximos meses</>,
            form.recurring,
            recurring => {
              setForm(prev => ({ ...prev, recurring }));
              setError('');
            },
          )}
          <p className="text-xs text-muted pl-6">
            {form.recurring
              ? `Será copiado para o mês seguinte com o mesmo valor e dia${form.grouped ? ' e o cartão de cada item' : ''}, até você desmarcar.`
              : 'Fica só neste mês.'}
          </p>
        </div>
      )}
      {config.installments && !form.grouped && (
        <fieldset>
          <legend className={labelClass}>Parcelas (opcional)</legend>
          <div className="flex items-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              min="1"
              aria-label="Parcela atual"
              placeholder="Atual"
              className={inputClass}
              value={form.currentInstallment}
              onChange={e => updateField('currentInstallment', e.target.value)}
            />
            <span className="text-muted text-sm" aria-hidden="true">de</span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              aria-label="Total de parcelas"
              placeholder="Total"
              className={inputClass}
              value={form.totalInstallments}
              onChange={e => updateField('totalInstallments', e.target.value)}
            />
          </div>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-bad"><AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />{error}</p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isSaving}
          className="flex-1 flex items-center justify-center gap-2 bg-accent-solid text-on-accent text-sm font-bold min-h-[48px] rounded-xl hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait transition-colors"
        >
          {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {isNew ? 'Adicionar' : 'Salvar'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 min-h-[48px] text-muted text-sm hover:text-ink transition-colors rounded-xl"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
