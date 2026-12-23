import React, { useRef } from 'react';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { MAX_INVOICES } from '../hooks/useReconciliation';
import { readInvoiceFile } from '../lib/invoiceFile';
import { InvoiceFile } from '../types';
import { CurrencyInput } from './CurrencyInput';
import { Panel, ReconcileViewProps } from './ReconcileView';

const inputClass = "w-full min-h-[44px] bg-canvas border border-edge rounded-xl px-4 py-2.5 text-sm placeholder:text-muted focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-soft mb-1.5";

export function ReconcileUpload({ state, cards, startCardId, monthLabel }: ReconcileViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { drafts } = state;
  const limit = Math.min(MAX_INVOICES, cards.length);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen: File[] = Array.from(e.target.files ?? []);
    // Permite escolher o mesmo arquivo de novo
    e.target.value = '';
    if (chosen.length === 0) return;
    state.setError('');
    const files: InvoiceFile[] = [];
    const problems: string[] = [];
    for (const file of chosen) {
      try {
        files.push(await readInvoiceFile(file));
      } catch (err) {
        problems.push((err as Error).message);
      }
    }
    const room = Math.max(limit - drafts.length, 0);
    if (files.length > room) {
      problems.push(`Envie no máximo ${limit} fatura${limit > 1 ? 's' : ''}: uma por cartão.`);
    }
    state.addFiles(files.slice(0, room), cards, startCardId);
    state.setError(problems.join('\n'));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (state.isAnalyzing) return;
    if (drafts.length === 0) return state.setError('Escolha o arquivo da fatura.');
    if (drafts.some(d => !cards.some(c => c.id === d.cardId))) return state.setError('Escolha o cartão de cada arquivo.');
    // O mesmo cartão duas vezes faria o mesmo lançamento conferir duas compras
    if (new Set(drafts.map(d => d.cardId)).size < drafts.length) return state.setError('Cada arquivo precisa ser de um cartão diferente.');
    state.analyze();
  };

  return (
    <Panel monthLabel={monthLabel}>
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {drafts.length > 0 && (
          <ul className="space-y-3">
            {drafts.map(draft => (
              <li key={draft.key} className="p-3 bg-raised/40 border border-line rounded-2xl space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 shrink-0 text-accent" aria-hidden="true" />
                  <p className="min-w-0 mr-auto text-sm font-bold truncate">{draft.file.name}</p>
                  <button type="button" disabled={state.isAnalyzing} onClick={() => state.removeDraft(draft.key)} aria-label={`Remover ${draft.file.name}`}
                    className="w-11 h-11 -m-2 flex items-center justify-center shrink-0 text-muted hover:text-ink rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${draft.key}-card`} className={labelClass}>Cartão</label>
                    <select id={`${draft.key}-card`} className={inputClass} value={draft.cardId} onChange={e => state.updateDraft(draft.key, { cardId: e.target.value })}>
                      <option value="">Escolha…</option>
                      {cards.map(card => (
                        <option key={card.id} value={card.id} disabled={drafts.some(d => d.key !== draft.key && d.cardId === card.id)}>{card.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${draft.key}-total`} className={labelClass}>Total no banco (opcional)</label>
                    <CurrencyInput id={`${draft.key}-total`} inputMode="numeric" className={inputClass} value={draft.total} onChange={total => state.updateDraft(draft.key, { total })} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {drafts.length < limit && (
          <button type="button" disabled={state.isAnalyzing} onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[64px] flex items-center justify-center gap-2 bg-raised border border-dashed border-edge hover:bg-line font-bold text-sm px-4 py-3 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            {drafts.length === 0 ? 'Escolher faturas (CSV ou PDF)' : 'Adicionar outra fatura'}
          </button>
        )}
        <input ref={fileInputRef} type="file" multiple accept=".csv,text/csv,.pdf,application/pdf" className="hidden" onChange={handleFileChange} />

        <p className="text-xs text-muted">
          CSV do Nubank ou C6, ou PDF. Nos PDFs do Santander, Nubank e C6 o total é lido sozinho; nos outros bancos, informe.
        </p>

        {state.links.length > 0 && (
          <button type="button" onClick={() => state.setShowLinks(true)} className="min-h-[44px] text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Vínculos salvos ({state.links.length})
          </button>
        )}

        {state.error && <p role="alert" className="text-sm text-bad whitespace-pre-line break-words">{state.error}</p>}

        <button
          type="submit"
          disabled={state.isAnalyzing}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold py-3 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {state.isAnalyzing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {state.isAnalyzing ? 'Conferindo…' : drafts.length > 1 ? `Conferir as ${drafts.length} faturas` : 'Conferir'}
        </button>
      </form>
    </Panel>
  );
}
