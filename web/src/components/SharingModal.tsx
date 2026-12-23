import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Copy, Handshake, Loader2, Send } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { useModal } from '../hooks/useModal';
import { api } from '../lib/api';
import { formatCurrency } from '../lib/utils';
import { InvitePreview, Sharing } from '../types';
import { ModalShell } from './ModalShell';

const primary = 'min-h-[48px] px-4 flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-on-accent text-sm font-bold rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const secondary = 'min-h-[48px] px-4 flex items-center justify-center gap-2 bg-raised border border-line hover:border-edge text-sm font-bold rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const quiet = 'min-h-[44px] px-3 text-sm text-muted hover:text-ink rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const danger = 'min-h-[44px] px-3 text-sm font-semibold text-bad hover:bg-bad/10 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-bad';

const monthName = (key: string) => format(parseISO(`${key}-01`), 'MMMM', { locale: ptBR });
const pretty = (code: string) => code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
const message = (e: unknown) => (e instanceof Error ? e.message : 'Erro inesperado.');

/** Mais → Dividir gastos: mostrar os seus compartilhados para alguém e ver os de quem divide com você */
export function SharingModal({ isOpen, onClose, onChanged }: { isOpen: boolean; onClose: () => void; /** Os totais do mês mudaram */ onChanged: () => void }) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [sharing, setSharing] = useState<Sharing | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [stopping, setStopping] = useState<'showing' | 'seeing' | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const latest = useRef({ sharing, onChanged });
  latest.current = { sharing, onChanged };

  useEffect(() => {
    if (!isOpen) return;
    setCode(''); setError(''); setPreview(null); setStopping(null);
    let cancelled = false;
    const load = () => api.getSharing().then(next => {
      if (cancelled) return;
      if (latest.current.sharing?.invite && next.showingTo) latest.current.onChanged();
      setLoadError('');
      setSharing(next);
    }).catch(e => { if (!cancelled) setLoadError(message(e)); });
    void load();
    // Quem enviou o código por outro app volta e já vê se a pessoa aceitou
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOpen]);

  const run = async <T,>(action: () => Promise<T>) => {
    setBusy(true);
    setError('');
    try { return await action(); }
    catch (e) { setError(message(e)); return null; }
    finally { setBusy(false); }
  };

  const change = async (action: () => Promise<Sharing>) => {
    const next = await run(action);
    if (next) setSharing(next);
    return next;
  };

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.replace(/[^A-Z0-9]/g, '').length < 8) return setError('O código tem 8 letras e números.');
    const found = await run(() => api.previewInvite(code));
    if (found) setPreview(found);
  };

  const accept = async () => {
    const name = preview!.name;
    if (!await change(() => api.acceptInvite(code))) return setPreview(null);
    onChanged();
    onClose();
    toast.success(`Agora você divide gastos com ${name}`, { description: `O card "Dividido com ${name}" está no seu início.` });
  };

  const stop = async (side: 'showing' | 'seeing') => {
    if (!await change(() => api.stopSharing(side))) return;
    setStopping(null);
    onChanged();
    toast.success(side === 'showing' ? 'Seus compartilhados não aparecem mais para ninguém.' : 'O card saiu do seu início.');
  };

  const text = (value: string) => `Quero dividir meus gastos com você no Portal de Gastos.\nNo app: Mais → Dividir gastos → digite o código ${pretty(value)}\nVale por 24 horas.`;
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(pretty(value)); toast.success('Código copiado!'); }
    catch { toast.error('Não foi possível copiar.'); }
  };
  const send = async (value: string) => {
    if (!navigator.share) return copy(value);
    try { await navigator.share({ text: text(value) }); } catch { /* desistiu de enviar */ }
  };

  const linked = (side: 'showing' | 'seeing', name: string, since: string) => (
    <div className="mt-3 p-3 rounded-2xl border border-line">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-full bg-cat-shared/15 text-cat-shared flex items-center justify-center font-bold shrink-0" aria-hidden="true">{name[0]}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{name}</p>
          <p className="text-xs text-muted">{side === 'showing' ? 'Vê' : 'Você vê'} desde {monthName(since)}</p>
        </div>
        {stopping !== side && <button type="button" onClick={() => setStopping(side)} className={danger}>Parar</button>}
      </div>
      {stopping === side && (
        <div className="mt-3 pt-3 border-t border-line" role="alert">
          <p className="text-sm text-soft">
            {side === 'showing'
              ? `O card sai do app de ${name} e a parte dessa pessoa deixa de contar no saldo dela a partir deste mês.`
              : `O card sai do seu início e a sua parte deixa de contar no saldo a partir deste mês.`}
            {' '}Os meses anteriores não mudam.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => void stop(side)} className={danger}>{side === 'showing' ? 'Parar de mostrar' : 'Parar de ver'}</button>
            <button type="button" onClick={() => setStopping(null)} className={quiet}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );

  const padding = { paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' };

  if (preview) {
    return (
      <ModalShell isOpen={isOpen} dialogRef={dialogRef} onClose={onClose} titleId="sharing-title" title={`Dividir gastos com ${preview.name}?`} icon={Handshake} iconClassName="bg-cat-shared/15 text-cat-shared ring-cat-shared/20">
        <div className="p-6 space-y-5" style={padding}>
          <div className="p-4 rounded-2xl bg-raised">
            <p className="text-xs text-muted">Sua parte em {monthName(preview.monthKey)} ({preview.percent.toLocaleString('pt-BR')}%)</p>
            <p className="mt-0.5 text-3xl font-semibold font-display tabular-nums">{formatCurrency(preview.mine)}</p>
            <p className="mt-1 text-xs text-muted">de {formatCurrency(preview.total)} em compartilhados</p>
          </div>
          <p className="text-sm text-soft leading-relaxed">
            Sua parte entra nos seus gastos a partir de {monthName(preview.monthKey)}. Quem lança e define a divisão é {preview.name}.
          </p>
          {preview.similar.length > 0 && (
            <div className="p-4 rounded-2xl border border-warn/30 bg-warn/10">
              <p className="flex items-center gap-2 text-sm font-bold text-warn"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />Pode contar em dobro</p>
              <p className="mt-1.5 text-sm text-soft">Você já lançou com o mesmo nome:</p>
              <ul className="mt-1">
                {preview.similar.map((s, i) => <li key={i} className="flex justify-between text-sm font-semibold tabular-nums"><span>{s.description}</span><span>{formatCurrency(s.value)}</span></li>)}
              </ul>
              <p className="mt-1.5 text-sm text-soft">Se for o mesmo gasto, apague o seu depois de aceitar.</p>
            </div>
          )}
          <div className="space-y-1">
            <button type="button" disabled={busy} onClick={() => void accept()} className={`${primary} w-full`}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Aceitar
            </button>
            <button type="button" onClick={() => setPreview(null)} className={`${quiet} w-full flex items-center justify-center gap-1.5`}><ArrowLeft className="w-4 h-4" aria-hidden="true" />Voltar</button>
          </div>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell isOpen={isOpen} dialogRef={dialogRef} onClose={onClose} titleId="sharing-title" title="Dividir gastos" icon={Handshake} iconClassName="bg-cat-shared/15 text-cat-shared ring-cat-shared/20">
      {!sharing && (loadError
        ? <p role="alert" className="p-6 text-sm text-bad" style={padding}>{loadError}</p>
        : <p role="status" className="p-6 text-sm text-muted" style={padding}>Carregando…</p>)}
      {sharing && (
        <div style={padding}>
          <section className="p-6">
            <h3 className="text-sm font-bold">Mostrar os meus compartilhados</h3>
            {sharing.showingTo ? linked('showing', sharing.showingTo.name, sharing.showingTo.since) : sharing.invite ? (
              <div className="step-in">
                <p className="mt-3 py-5 rounded-2xl bg-raised text-center text-3xl font-bold font-mono tracking-widest" aria-label={`Código ${sharing.invite.code.split('').join(' ')}`}>{pretty(sharing.invite.code)}</p>
                <p className="mt-2 text-xs text-muted text-center">Vale uma vez só, por 24 horas.</p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void copy(sharing.invite!.code)} className={secondary}><Copy className="w-4 h-4" aria-hidden="true" />Copiar</button>
                  <button type="button" onClick={() => void send(sharing.invite!.code)} className={primary}><Send className="w-4 h-4" aria-hidden="true" />Enviar</button>
                </div>
                <button type="button" disabled={busy} onClick={() => void change(api.cancelInvite)} className={`${quiet} w-full mt-1`}>Cancelar código</button>
              </div>
            ) : (
              <>
                <p className="mt-1.5 text-sm text-soft leading-relaxed">A outra pessoa vê no app dela o nome, a data, o valor e a parcela. Não vê cartão, tag, local nem os seus outros gastos.</p>
                <button type="button" disabled={busy} onClick={() => void change(api.createInvite)} className={`${primary} w-full mt-4`}>Gerar código</button>
              </>
            )}
          </section>
          <section className="p-6 border-t border-line">
            <h3 className="text-sm font-bold">{sharing.seeing ? 'Compartilhados que eu vejo' : 'Recebi um código'}</h3>
            {sharing.seeing ? linked('seeing', sharing.seeing.name, sharing.seeing.since) : (
              <form onSubmit={check} noValidate>
                <div className="mt-3 flex gap-2">
                  <label htmlFor="sharing-code" className="sr-only">Código recebido</label>
                  <input id="sharing-code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX"
                    aria-invalid={!!error} aria-describedby={error ? 'sharing-error' : undefined}
                    onChange={e => { setError(''); setCode(pretty(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))); }}
                    className="flex-1 min-w-0 min-h-[48px] bg-canvas border border-edge rounded-xl px-4 font-mono font-bold tracking-widest placeholder:font-normal placeholder:text-muted focus:outline-none focus:border-accent" />
                  <button type="submit" disabled={busy} className={secondary}>Continuar</button>
                </div>
                {error && <p id="sharing-error" role="alert" className="mt-2 text-sm text-bad">{error}</p>}
              </form>
            )}
          </section>
        </div>
      )}
    </ModalShell>
  );
}
