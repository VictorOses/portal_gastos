import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { CaptureKeyStatus } from '../types';

const buttonClass = 'min-h-[44px] px-3 rounded-xl border border-line bg-raised text-sm font-bold hover:border-zinc-600 transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70';

const formatWhen = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;

/** Chave de acesso do atalho do iPhone: gerar, revogar e o passo a passo para colar no atalho */
export function CaptureKeySettings() {
  const [status, setStatus] = useState<CaptureKeyStatus | null>(null);
  // O texto da chave só existe logo após gerar; ao fechar o painel ele some
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getCaptureKey().then(setStatus).catch(() => setStatus({ active: false }));
  }, []);

  const endpoint = `${window.location.origin}/api/capturas`;

  const generate = async () => {
    if (busy) return;
    if (status?.active && !window.confirm('Gerar uma nova chave desliga a atual: você terá que colar a nova no atalho do iPhone. Continuar?')) return;
    setBusy(true);
    try {
      const created = await api.createCaptureKey();
      setNewKey(created.key);
      setStatus(created.status);
      setCopied(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível gerar a chave.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (busy || !window.confirm('Revogar a chave faz o atalho do iPhone parar de avisar as compras. Continuar?')) return;
    setBusy(true);
    try {
      await api.revokeCaptureKey();
      setNewKey(null);
      setStatus({ active: false });
      toast.success('Chave revogada.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível revogar a chave.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Copiado!');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };

  const lastUsed = formatWhen(status?.lastUsedAt);

  return (
    <div className="space-y-3 text-sm">
      <p className="text-gray-400">
        {status === null
          ? 'Carregando…'
          : status.active
            ? <>Chave ativa <span className="font-mono text-gray-200">{status.prefix}…</span>{lastUsed ? <> · último aviso em {lastUsed}</> : <> · ainda sem avisos</>}</>
            : 'Nenhuma chave ativa. Gere uma para o atalho do iPhone poder avisar suas compras.'}
      </p>

      {newKey && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-3 space-y-2">
          <p className="text-amber-200 font-bold">Copie a chave agora: ela não será mostrada de novo.</p>
          <code className="block break-all rounded-lg bg-canvas border border-line p-2 font-mono text-xs select-all">{newKey}</code>
          <button type="button" onClick={() => void copy(newKey)} className={buttonClass}>
            {copied ? <Check className="inline w-4 h-4 mr-1.5" aria-hidden="true" /> : <Copy className="inline w-4 h-4 mr-1.5" aria-hidden="true" />}
            {copied ? 'Copiada' : 'Copiar chave'}
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void generate()} disabled={busy} className={buttonClass}>
          {busy ? <Loader2 className="inline w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" /> : <KeyRound className="inline w-4 h-4 mr-1.5" aria-hidden="true" />}
          {status?.active ? 'Gerar nova chave' : 'Gerar chave'}
        </button>
        {status?.active && (
          <button type="button" onClick={() => void revoke()} disabled={busy} className={`${buttonClass} text-rose-300`}>
            Revogar
          </button>
        )}
      </div>

      <p className="text-xs text-gray-400">A chave só permite criar avisos de compra. Ela não lê nem altera seus lançamentos.</p>

      <details className="rounded-xl border border-line bg-canvas/60">
        <summary className="min-h-[44px] flex items-center px-3 font-bold cursor-pointer">Como montar o atalho no iPhone</summary>
        <ol className="list-decimal pl-8 pr-3 pb-3 space-y-2 text-gray-300">
          <li>No app <strong>Atalhos</strong>, vá em <strong>Automação → +</strong> e escolha <strong>Quando eu receber uma notificação do app</strong>. Selecione o app do seu banco.</li>
          <li>Toque em <strong>Adicionar Filtro</strong> e use o corpo da notificação contendo "compra" e "aprovada", para só enviar avisos de compra.</li>
          <li>Adicione a ação <strong>Obter Conteúdo de URL</strong> com a URL <code className="font-mono text-xs break-all">{endpoint}</code> e método <strong>POST</strong>.</li>
          <li>Em <strong>Cabeçalhos</strong>, adicione <code className="font-mono text-xs">X-Chave-Captura</code> com a chave gerada acima.</li>
          <li>Em <strong>Corpo da Solicitação</strong>, escolha <strong>JSON</strong> e adicione o campo de texto <code className="font-mono text-xs">texto</code> com a variável <strong>Corpo</strong> da notificação.</li>
          <li>Marque <strong>Executar imediatamente</strong>, desligue <strong>Notificar</strong> e salve.</li>
        </ol>
        <div className="px-3 pb-3">
          <button type="button" onClick={() => void copy(endpoint)} className={buttonClass}>
            <Copy className="inline w-4 h-4 mr-1.5" aria-hidden="true" />
            Copiar endereço
          </button>
        </div>
      </details>
    </div>
  );
}
