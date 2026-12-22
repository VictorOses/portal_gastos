import { fileURLToPath } from 'node:url';
import { build } from 'vite';

/** Compila um arquivo do front (a partir de web/src) só em memória: nada é gravado e nenhum servidor fica aberto */
export async function load(file) {
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    ssr: { noExternal: true },
    build: { ssr: fileURLToPath(new URL(`../src/${file}`, import.meta.url)), write: false },
  });
  return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`);
}
