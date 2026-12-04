import { InvoiceFile } from '../types';

/** Mesmos limites da API */
const MAX_CSV_LENGTH = 300_000;
const MAX_PDF_BYTES = 2_000_000;

/** PDF segue para a API em Base64 */
async function readPdf(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** CSV normalmente vem em UTF-8; se foi salvo de novo pelo Excel, costuma vir em Windows-1252 */
async function readCsv(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Lê o arquivo escolhido; lança erro com a mensagem para o usuário */
export async function readInvoiceFile(file: File): Promise<InvoiceFile> {
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  if (isPdf && file.size > MAX_PDF_BYTES) throw new Error(`${file.name}: o PDF é grande demais (máximo de 2 MB).`);
  const content = await (isPdf ? readPdf(file) : readCsv(file)).catch(() => null);
  if (content === null) throw new Error(`${file.name}: não foi possível ler o arquivo.`);
  if (!isPdf && content.length > MAX_CSV_LENGTH) throw new Error(`${file.name}: o arquivo é grande demais para uma fatura.`);
  return { name: file.name, content, isPdf };
}
