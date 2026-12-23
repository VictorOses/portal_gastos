# Portal de Gastos — API

API .NET 8 + PostgreSQL que guarda os dados do Portal de Gastos e concentra as regras de negócio
(meses em cadeia, saldo herdado, parcelas, totais).

## Estrutura

| Projeto | Papel |
|---|---|
| `ApiPortalGastos` | Web API: controllers, JWT, Swagger, tratamento de erros |
| `ApiPortalGastos.Application` | Serviços (casos de uso), DTOs e a regra de meses (`Financas/ResolvedorDeMeses.cs`) |
| `ApiPortalGastos.Domain` | Entidades com validação (`Usuario`, `Cartao`, `MesFinanceiro`, `Lancamento`) |
| `ApiPortalGastos.Infra.Data` | EF Core + PostgreSQL (Npgsql), mapeamentos, migrations, hash de senha (BCrypt) |
| `ApiPortalGastos.IoC` | Registro de dependências |
| `ApiPortalGastos.Tests` | Testes (xUnit) com banco em memória — não usam PostgreSQL |

## Primeira vez

Pré-requisitos: .NET SDK 8+ e PostgreSQL rodando (local, Docker, ou um banco gerenciado como o do Render).

```bash
cd api

# 1. Ferramentas locais (dotnet-ef)
dotnet tool restore

# 2. Connection string — fica fora do projeto (user-secrets), nunca no appsettings
cd ApiPortalGastos
dotnet user-secrets set "ConnectionStrings:PortalGastos" "Host=localhost;Port=5432;Database=portal_gastos;Username=postgres;Password=SUA_SENHA"
cd ..

# 3. Cria o banco e as tabelas (o banco "portal_gastos" precisa já existir no servidor Postgres)
dotnet ef database update -p ApiPortalGastos.Infra.Data -s ApiPortalGastos
```

> Prefere rodar o SQL na mão (ex.: psql, pgAdmin)? O script equivalente está em `sql/001_inicial.sql`
> (crie o banco antes com `CREATE DATABASE portal_gastos;`).

## Rodar

Junto com o front, na raiz do projeto: `pnpm dev`. Só a API:

```bash
cd api/ApiPortalGastos
dotnet run
```

- API: http://localhost:5117
- Swagger (documentação e testes das rotas): http://localhost:5117/swagger
- O front (`web/`) repassa `/api` para essa porta.

## Testes

```bash
cd api
dotnet test
```

(ou `pnpm test` na raiz)

## Configuração

| Chave | Onde | Observação |
|---|---|---|
| `ConnectionStrings:PortalGastos` | user-secrets / variável de ambiente | Obrigatória |
| `Jwt:Chave` | `appsettings.Development.json` (só dev) | **Em produção**, defina por variável de ambiente (`Jwt__Chave`), com 32+ caracteres aleatórios |
| `Jwt:ExpiracaoHoras` | `appsettings.json` | Padrão: 24 h |
| `Cors:Origens` | `appsettings.json` | Origens do front que podem chamar a API diretamente |
| `ChaveDeAcesso:Dominio` / `ChaveDeAcesso:Origens` | `appsettings.json` (dev: `appsettings.Development.json`) | Endereço em que o "Entrar sem senha" vale. Mudar o domínio invalida as chaves já ativadas |
| `Push:ChavePublica` / `Push:ChavePrivada` | user-secrets / variável de ambiente (dev: `appsettings.Development.json`) | Par VAPID para notificação Web Push (ex.: aviso de compra detectada). Gere com `WebPush.VapidHelper.GenerateVapidKeys()`; nunca reaproveite a chave de dev em produção. Sem configurar, o envio é desligado (best-effort, não quebra a captura) |
| `Push:Assunto` | user-secrets / variável de ambiente (opcional) | Identifica o remetente perante o serviço de push do navegador (protocolo VAPID, ex.: `mailto:contato@seudominio.com`); não envia e-mail. Opcional — sem configurar, usa um valor padrão |
| `Gemini:Chave` | user-secrets / variável de ambiente (`Gemini__Chave`) | Chave do Gemini (https://aistudio.google.com/apikey) para o "Pergunte ao app". Opcional: sem ela, o recurso fica escondido. No plano gratuito, o Google pode usar o que recebe para melhorar os produtos dele |
| `Gemini:Modelo` | user-secrets / variável de ambiente (opcional) | Padrão: `gemini-3.5-flash-lite` |
| `Gemini:LimiteDiario` | user-secrets / variável de ambiente (opcional) | Perguntas por dia somando todas as contas (padrão: 500, a cota gratuita). Ao chegar nele, a API nem chama a IA |

## Deploy (Render)

Ver `render.yaml` na raiz do repositório (Blueprint: um único serviço Docker + Postgres gerenciado).
A própria API serve o front: o `Dockerfile` builda o `web/` (Vite) e copia `dist/` para `wwwroot/`
dentro da imagem; `Program.cs` serve esses arquivos (`UseStaticFiles` + `MapFallbackToFile` para as
rotas da SPA) no mesmo domínio e porta da API. **Front e API no mesmo domínio é proposital**: hospedar
em subdomínios diferentes do Render faz o cookie de sessão virar cookie de terceiros, bloqueado pelo
Safari/iOS (e cada vez mais por outros navegadores) mesmo com `SameSite=None; Secure` configurado certo.

Pontos importantes:

- A connection string que o Render injeta (`ConnectionStrings__PortalGastos`) vem no formato URI
  (`postgres://usuario:senha@host/banco`); `PostgresConfig.ParaFormatoNpgsql` converte automaticamente
  para o formato que o Npgsql espera — nenhuma ação manual necessária.
- `Jwt__Chave` é gerada automaticamente pelo Render (`generateValue: true`); não reaproveite a chave de
  desenvolvimento (`appsettings.Development.json`) em produção.
- `VITE_API_URL` **não é usada** nesse deploy (front e API são a mesma origem; `api.ts` usa `/api`
  relativo). Só define essa variável se um dia o front voltar a ser hospedado separado.
- `Cors:Origens` continua existindo para desenvolvimento/testes diretos, mas não é mais necessária em
  produção (mesma origem não aciona CORS).
- As migrations **não** são aplicadas automaticamente no deploy — depois de criar o banco no Render, rode
  você mesmo `dotnet ef database update` apontando a connection string externa do banco (disponível no
  painel do Render), ou aplique o `sql/001_inicial.sql` direto via `psql`.
- `/swagger` fica desabilitado fora de `Development` (não exposto em produção).

## Rotas

Todas exceto `login` e `chave-de-acesso` exigem sessão autenticada — normalmente via o cookie httpOnly que `login` define
automaticamente (`credentials: 'include'` no front), ou via `Authorization: Bearer <token>` para
chamadas diretas (ex.: Swagger, scripts). **`registrar` não é público**: só quem já tem sessão pode
criar conta nova (não existe fluxo de autocadastro). Erros vêm como ProblemDetails com a mensagem em
português no campo `detail`. `registrar`, `login` e `logout` têm rate limiting (10 requisições/minuto
por IP, 429 ao estourar).

| Método | Rota | O quê |
|---|---|---|
| POST | `/api/auth/registrar` | Cria conta nova com perfil `administrador` true/false (**só administrador**, 403 para os demais; não muda a sessão de quem está criando) |
| GET | `/api/usuarios` | Contas cadastradas, sem senhas (**só administrador**: campo `Administrador` do usuário ou e-mail em `Admin__Emails`, separados por vírgula) |
| POST | `/api/usuarios/{id}/redefinir-senha` | Gera senha temporária aleatória; o texto só vem nessa resposta. Remove também as chaves de acesso da conta (**só administrador**) |
| DELETE | `/api/usuarios/{id}` | Exclui a conta e todos os dados dela, sem desfazer. Não exclui a si mesmo nem outro administrador (**só administrador**) |
| POST | `/api/auth/login` | Define o cookie de sessão |
| POST | `/api/auth/chave-de-acesso/opcoes` | Entrar sem senha, passo 1: pedido no formato WebAuthn para o aparelho (vale uma vez, por 5 minutos) |
| POST | `/api/auth/chave-de-acesso` | Passo 2: confere a resposta assinada e define o cookie de sessão |
| POST | `/api/auth/logout` | Apaga o cookie de sessão |
| GET | `/api/auth/eu` | Usuário logado |
| PATCH | `/api/auth/senha` | Troca a senha do usuário logado (mínimo de 8 caracteres) |
| GET/POST | `/api/chaves-de-acesso` | Aparelhos que entram com a biometria / ativa um (resposta ao pedido de `opcoes`) |
| POST | `/api/chaves-de-acesso/opcoes` | Pedido para ativar. Exige `senha`, dispensada até 10 minutos depois de entrar |
| DELETE | `/api/chaves-de-acesso/{id}` | Remove o aparelho: nele, volta a valer só a senha |
| GET/POST | `/api/cartoes` | Lista / cria cartão |
| PUT/DELETE | `/api/cartoes/{id}` | Edita / exclui (exclusão lógica) |
| POST | `/api/cartoes/{id}/restaurar` | Desfaz a exclusão |
| GET/POST | `/api/tags` | Lista (inclusive excluídas, `ativa: false`) / cria tag |
| GET | `/api/tags/historico` | Descrições usadas nos últimos 12 meses salvos, com a tag (base da sugestão no formulário) |
| PUT/DELETE | `/api/tags/{id}` | Renomeia / exclui (exclusão lógica) |
| POST | `/api/tags/{id}/restaurar` | Desfaz a exclusão |
| GET/PATCH | `/api/meses/{yyyy-MM}` | Mês calculado / altera salário, reserva, % compartilhado, saldo anterior informado e anotação |
| DELETE | `/api/meses/{yyyy-MM}` | Apaga o que foi salvo no mês (salário, reserva, saldo anterior informado e lançamentos); ele volta a ser derivado automaticamente do mês anterior |
| POST | `/api/meses/{yyyy-MM}/lancamentos` | Novo lançamento |
| PUT/DELETE | `/api/meses/{yyyy-MM}/lancamentos/{id}` | Edita / exclui lançamento. Ao editar, `categoria` é opcional: vazia, continua na mesma; preenchida, valem as regras da nova |
| PUT/DELETE | `/api/meses/{yyyy-MM}/categorias-ocultas/{Categoria}` | Esconde a categoria a partir do mês / mostra de novo |
| GET | `/api/meses/{yyyy-MM}/insights` | Tendência, categoria que mais mudou, gasto por tag, maiores lançamentos, projeção e evolução por categoria |
| GET | `/api/historico?ate=yyyy-MM&quantidade=6` | Entradas, gastos e saldo dos últimos meses |
| GET | `/api/busca?termo=uber&de=yyyy-MM&ate=yyyy-MM` | Busca gastos em até 24 meses pela descrição, item de grupo, tag ou valor (palavras em qualquer ordem, sem acento/maiúscula; `89,90` = valor exato, `89` = de 89,00 a 89,99); num grupo, conta só os itens que bateram, a menos que a descrição do grupo já baste; devolve total, total por mês e lançamentos. Nos compartilhados conta só a sua parte; entradas e categorias escondidas ficam de fora |
| GET | `/api/perguntas` | `{ disponivel, uso: { usadas, limite } }`: se o servidor tem a IA configurada (sem ela, o front esconde o "Pergunte ao app") e quantas perguntas já foram feitas hoje |
| POST | `/api/perguntas` | Pergunta sobre gastos em linguagem comum (`{ pergunta, anterior? }`, até 200 caracteres). A IA só transforma a pergunta em filtros; a busca e as somas são da API. Responde `{ entendida, filtros, resultado }` (`resultado` igual ao da busca). `anterior` = `filtros` da resposta passada, para continuar o assunto. Nada é gravado. Até 10 por minuto por usuário (429); IA fora do ar ou sem cota: 503 |
| POST | `/api/faturas/analisar` | Confere a fatura (CSV do Nubank ou do C6; PDF do Santander; outros PDFs por leitura genérica. No Nubank e no C6 o total é lido do próprio PDF; nos demais, ou quando a soma não bate, exige `totalInformado` e responde `leituraGenerica: true`) com os lançamentos do cartão no mês escolhido e no anterior; não grava nada. Reconhece compras somadas em um lançamento ou grupo (`grupos`: consolidado ou parcial, com a diferença). Corpo: `cartaoId`, `competencia`, `conteudo` (CSV) ou `pdf` (Base64) e `totalInformado` (opcional). Os vínculos salvos e os de `vinculosDaConferencia` fazem a descrição da fatura ser comparada pelo nome usado no app; o valor continua precisando conferir |
| GET / PUT | `/api/apelidos` | Vínculos entre uma descrição de fatura e o nome no app (`descricao`, `nomeNoApp`, `categoria`, `tagId`, `ignorar`). Um por loja (ignora acentos, números, `*` e `#`), para todos os cartões; entram no backup |
| DELETE | `/api/apelidos/{id}` | Apaga um vínculo; não altera lançamentos |
| POST | `/api/capturas` | **Sem cookie.** Usada pelo atalho do iPhone: cabeçalho `X-Chave-Captura` + corpo `{ "texto": "<corpo da notificação do banco>", "local": "<localização atual, opcional>" }`. Só cria avisos (nunca lançamentos). Responde `Registrada`, `Duplicada` ou `Ignorada` (texto que não é uma compra conhecida não é guardado). Precisa de compra aprovada, valor, data, hora e loja; o final do cartão é opcional (fica vazio) e data sem ano é completada; o `local` nunca impede o aviso, e um segundo envio igual (`Duplicada`) completa o que faltava; 401 sem chave válida; limite de 60 chamadas/min por IP |
| GET | `/api/compras-detectadas` | Avisos pendentes e os tratados nos últimos 7 dias (loja, valor, data, hora, final do cartão, status e, nos pendentes, o local) |
| POST | `/api/compras-detectadas/{id}/incluida` · `/descartada` · `/pendente` | Só muda o status do aviso (incluir ou descartar apaga o local dele); o lançamento é criado pelo fluxo normal de novo lançamento |
| PUT | `/api/compras-detectadas/{id}/local` | Define ou apaga (vazio) o local de um aviso pendente |
| GET / POST / DELETE | `/api/chave-de-captura` | Situação da chave ativa (nunca o texto), gerar uma nova (revoga a anterior; o texto só vem nessa resposta) e revogar. Só o hash SHA-256 fica no banco |
| GET | `/api/compartilhamento` | Dividir gastos: `{ convite, mostrandoPara, vendo }` (código em aberto, quem vê os meus compartilhados e de quem eu vejo) |
| POST / DELETE | `/api/compartilhamento/codigo` | Gera (o anterior deixa de valer) / cancela o código. Uso único, 24 horas |
| POST | `/api/compartilhamento/conferir` | `{ codigo }` → o que vai passar a aparecer, a parte do usuário e os gastos dele com o mesmo nome. Não grava. 10/min por usuário, junto com `aceitar` |
| POST | `/api/compartilhamento/aceitar` | `{ codigo }`: passa a ver e a contar a sua parte a partir do mês atual |
| DELETE | `/api/compartilhamento/mostrando` / `vendo` | Para de mostrar / de ver, a partir do mês atual. Os meses anteriores não mudam |
| GET | `/api/backup` | Exporta tudo (mesmo formato do backup do front) |
| POST | `/api/backup?substituir=false` | Importa um backup (409 se a conta já tiver dados e `substituir` for false) |
| GET | `/api/push/chave-publica` | **Sem sessão.** Chave pública VAPID para o front assinar a inscrição (`{ chavePublica }`, `null` se o servidor não tiver push configurado) |
| POST | `/api/push/inscricao` | Cria/atualiza a inscrição Web Push deste navegador (`endpoint`, `chaveP256dh`, `chaveAuth`); idempotente |
| DELETE | `/api/push/inscricao?endpoint=...` | Remove a inscrição deste navegador, se existir |

## Regras de negócio

Ver `ApiPortalGastos.Application/Financas/ResolvedorDeMeses.cs`:

- Mês **nunca editado** não existe no banco: é derivado do anterior (gastos fixos e parcelas em aberto
  copiados, reserva herdada), em cadeia até o primeiro mês salvo. Na primeira alteração ele é gravado,
  mantendo os mesmos IDs que o front já recebeu.
- Parcelas e recorrentes também chegam aos meses seguintes **já salvos** (`PropagadorDeLancamentos`): incluir, corrigir ou apagar
  o original acompanha as cópias, exceto as que o usuário editou ou apagou à mão.
- **Saldo anterior** é sempre recalculado = menor entre (salário + entradas − gastos do mês anterior) e a
  reserva desejada dele. Editar um mês passado atualiza os seguintes. O usuário pode **informar** esse valor
  manualmente (`saldoAnteriorInformado` no PATCH), substituindo o cálculo automático só para aquele mês.
- **Dividir gastos:** o mês traz em `recebido` os compartilhados de quem divide com o usuário (sem cartão, tag e local); a parte dele já está em
  `totais.gastos`. `compartilhadoCom` é quem vê os dele. Nada é copiado: só a ligação fica no banco.
- **Gastos compartilhados** (categoria `Compartilhado`): no saldo entra só a parte do usuário
  (`percentualCompartilhado` do mês, padrão 60%, herdado pelos meses seguintes). No uso do cartão conta o valor cheio.
  Compartilhados marcados como `recorrente` são copiados para o mês seguinte (até serem desmarcados).
- **Lançamento agrupado**: envie `itens` (descrição, valor, data) e o valor do lançamento vira a soma deles.
  Cada item pode ter `tagId` e `cartaoId` próprios; vazio = vale o do grupo. O uso do cartão, a conferência de fatura
  e o filtro da busca consideram o cartão de cada item. O cartão nunca muda totais nem saldo.
  Funciona em qualquer categoria; grupos não podem ser parcelados.
- Crédito exige cartão; só crédito pode ser parcelado; data do lançamento precisa estar no mês.
- Cartão excluído vira inativo (os lançamentos antigos continuam apontando para ele).
- **Tags**: cada usuário tem as suas (conta nova começa com `Tag.Sugestoes`); nomes únicos entre as ativas (sem diferenciar
  maiúsculas), até 30 caracteres. Cada lançamento tem no máximo uma (`tagId`) e cada item de grupo pode ter a sua (vazio =
  vale a do grupo). Só tags ativas do próprio usuário podem ser escolhidas; manter a que o lançamento já tinha é sempre
  permitido. Excluir = inativar. Tags são copiadas junto nos meses derivados e vão no backup (`tags`). Não mudam nenhum cálculo.
- **Categoria escondida** (`categorias_ocultas`, uma por usuário e categoria): a partir do mês escolhido, os lançamentos
  dela continuam salvos (e copiados para os meses seguintes), mas não contam nos totais, no saldo, no histórico nem no uso
  dos cartões. Meses anteriores não mudam. Mostrar de novo apaga o registro: volta a contar em todos os meses.
  Faz parte do backup.
- **Anotação do mês** (`Nota`, até 1000 caracteres): texto livre, não entra em nenhum cálculo e não é
  copiada para o mês seguinte. `null`/omitido no PATCH não altera; string vazia apaga.
