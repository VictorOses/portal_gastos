import React, { useEffect, useRef, useState } from 'react';
import { DatabaseBackup, Download, Upload, TriangleAlert, MonitorUp, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import { parseBackup } from '../lib/backup';
import { AppState } from '../types';
import { ModalShell } from './ModalShell';

export type ImportOutcome = 'ok' | 'conflict' | 'error';

interface DataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: () => Promise<void>;
  onImport: (state: AppState, replace: boolean) => Promise<ImportOutcome>;
  lastBackupAt: string | null;
  /** Dados da versão antiga (só no navegador), se existirem */
  browserData: AppState | null;
  browserDataMigratedAt: string | null;
}

interface PendingImport {
  state: AppState;
  label: string;
}

export function DataModal({ isOpen, onClose, onExport, onImport, lastBackupAt, browserData, browserDataMigratedAt }: DataModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [fileError, setFileError] = useState('');
  // Importação aguardando confirmação de substituição
  const [pending, setPending] = useState<PendingImport | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPending(null);
      setFileError('');
    }
  }, [isOpen]);

  const startImport = async (state: AppState, label: string, replace = false) => {
    setBusy('import');
    const outcome = await onImport(state, replace);
    setBusy(null);
    setPending(outcome === 'conflict' ? { state, label } : null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Allows choosing the same file again
    e.target.value = '';
    if (!file) return;
    try {
      setFileError('');
      await startImport(parseBackup(await file.text()), `o arquivo "${file.name}"`);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Arquivo inválido.');
    }
  };

  const handleExport = async () => {
    setBusy('export');
    await onExport();
    setBusy(null);
  };

  const browserMonths = browserData ? Object.keys(browserData.monthlyData).length : 0;

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="data-modal-title"
      title="Backup dos dados"
      description="Baixe um arquivo com tudo ou restaure de um backup."
      icon={DatabaseBackup}
      iconClassName="bg-accent-solid text-white"
    >
      <div className="p-6 space-y-5">
              {pending ? (
                <div role="alertdialog" aria-labelledby="replace-title" className="space-y-4">
                  <div className="flex items-start gap-3 p-4 rounded-2xl border border-rose-500/30 bg-rose-500/5">
                    <TriangleAlert className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                    <div className="space-y-1">
                      <p id="replace-title" className="font-bold text-sm">Substituir os dados da sua conta?</p>
                      <p className="text-xs text-gray-300">
                        Sua conta já tem dados. Importar {pending.label} vai <strong>apagar</strong> os meses, lançamentos e
                        cartões atuais e usar os do backup. Se quiser, baixe um backup antes.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => startImport(pending.state, pending.label, true)}
                      disabled={busy !== null}
                      className="w-full flex items-center justify-center gap-2 bg-rose-500 hover:bg-rose-600 disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-colors"
                    >
                      {busy === 'import' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                      Substituir dados
                    </button>
                    <button
                      type="button"
                      onClick={() => setPending(null)}
                      disabled={busy !== null}
                      className="w-full py-2.5 text-gray-400 hover:text-white text-sm transition-colors rounded-xl"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-sm text-gray-300">
                    Seus dados ficam salvos na sua conta. O backup gera um arquivo <strong>.json</strong> com tudo,
                    que pode ser restaurado depois nesta ou em outra conta.
                  </p>

                  {browserData && (
                    <div className="p-4 rounded-2xl border border-accent/30 bg-accent/5 space-y-3">
                      <div className="flex items-start gap-3">
                        <MonitorUp className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
                        <p className="text-xs text-gray-300">
                          Encontramos <strong className="text-white">{browserMonths} mês(es)</strong> salvos apenas neste
                          navegador (versão anterior do app).
                          {browserDataMigratedAt && (
                            <> Já enviados em {format(new Date(browserDataMigratedAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}.</>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => startImport(browserData, 'os dados deste navegador')}
                        disabled={busy !== null}
                        className="w-full flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-white font-bold py-2.5 rounded-xl transition-colors text-sm"
                      >
                        {busy === 'import' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                        {browserDataMigratedAt ? 'Enviar novamente para minha conta' : 'Enviar para minha conta'}
                      </button>
                    </div>
                  )}

                  <p className="text-xs text-gray-400">
                    {lastBackupAt
                      ? <>Último backup baixado neste navegador: <strong className="text-white">{format(new Date(lastBackupAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</strong></>
                      : 'Nenhum backup baixado neste navegador ainda.'}
                  </p>

                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={busy !== null}
                      className="w-full flex items-center justify-center gap-2 bg-raised border border-line hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-60 font-bold py-3 rounded-xl transition-colors"
                    >
                      {busy === 'export'
                        ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        : <Download className="w-4 h-4" aria-hidden="true" />}
                      Baixar backup (.json)
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={busy !== null}
                      className="w-full flex items-center justify-center gap-2 bg-raised border border-line hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-60 font-bold py-3 rounded-xl transition-colors"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      Restaurar de um arquivo
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                    {fileError && <p role="alert" className="text-xs text-rose-300 text-center">{fileError}</p>}
                  </div>
                </>
              )}
      </div>
    </ModalShell>
  );
}
