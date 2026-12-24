# AGENTS.md — Portal de Gastos

Diretrizes **específicas deste repositório** para agentes de IA. Complementam as diretrizes globais do
usuário (fluxo de planejamento/autorização, restrições de git, banco e dependências) — não as repetem nem
as substituem. Em caso de conflito, as regras globais e as permissões do `settings.json` prevalecem.

Convenção deste documento:
- **[Fato]** — identificado diretamente no código/configuração (com o arquivo de origem).
- **[Recomendação]** — orientação técnica derivada dos padrões existentes; não é regra imposta pelo código.
- **[Não identificado]** — não foi possível confirmar no repositório.

---

## 1. Identificação e objetivo

- **Nome:** Portal de Gastos.
- **Objetivo [Fato]:** controle financeiro pessoal — gastos fixos, cartão de crédito (com parcelas), PIX,
  gastos do dia a dia, gastos compartilhados, entradas extras, reserva mensal, tags, anotações e dashboards
  (`README.md`, `api/README.md`).
- **Usuários [Fato]:** multiusuário com isolamento por `UsuarioId`; não há cadastro público
  (só um usuário logado cria outra conta — `AuthController.Registrar`).
- **Idioma [Fato]:** interface, mensagens de erro e domínio em **português (pt-BR)**; moeda BRL.

## 2. Stack tecnológica e versões

### Backend (`api/`) [Fato]
| Item | Versão / origem |
|---|---|
| .NET / C# | `net8.0` em todos os `.csproj`; `Nullable` e `ImplicitUsings` habilitados |
| ASP.NET Core Web API (Controllers) | 8 |
| EF Core | 8.0.32 (`Microsoft.EntityFrameworkCore`, `.Relational`, `.Design`, `.InMemory`) |
| Provider PostgreSQL | `Npgsql.EntityFrameworkCore.PostgreSQL` 8.0.11 |
| Autenticação | `Microsoft.AspNetCore.Authentication.JwtBearer` 8.0.32 |
| Hash de senha | `BCrypt.Net-Next` 4.0.3 (custo 11) |
| Chave de acesso (WebAuthn) | `Fido2` 4.3.3 (Infra.Data); exige `Microsoft.Extensions.Configuration.Abstractions` 9.0.0 no IoC. Não usar 3.x nem 4.x anterior à 4.3.1 (falhas de segurança corrigidas) |
| Swagger | `Swashbuckle.AspNetCore` 6.9.0 (só em `Development`) |
| Ferramenta local | `dotnet-ef` 8.0.32 (`api/.config/dotnet-tools.json`) |
| Testes | xUnit 2.9.3, `xunit.runner.visualstudio` 2.8.2, `Microsoft.NET.Test.Sdk` 17.14.1, `Microsoft.AspNetCore.Mvc.Testing` 8.0.32 |

### Frontend (`web/`) [Fato — `web/package.json`]
| Item | Versão declarada |
|---|---|
| React / React DOM | ^19.0.0 |
| TypeScript | ~5.8.2 |
| Vite / `@vitejs/plugin-react` | ^6.2.0 / ^5.0.4 |
| Tailwind CSS (+ PostCSS, Autoprefixer) | ^3.4.19 |
| `motion` (animações e `Reorder`) | ^12.23.24 |
| `recharts` (gráficos) | ^3.8.1 |
| `sonner` (toasts) | ^2.0.7 |
| `lucide-react` (ícones) | ^0.546.0 |
| `date-fns` | ^4.1.0 |
| `clsx` + `tailwind-merge` (helper `cn`) | ^2.1.1 / ^3.5.0 |

### Raiz / infraestrutura [Fato]
- Gerenciador de pacotes: **pnpm** (`pnpm-lock.yaml` na raiz e em `web/`); `concurrently` 9.2.1 na raiz.
- Docker multi-stage (`api/Dockerfile`): `node:24-slim` (pnpm 9) → `dotnet/sdk:8.0` → `dotnet/aspnet:8.0`.
- Deploy: **VPS própria** (Contabo, Ubuntu 24.04 + Docker + PostgreSQL 16 nativo + Nginx/Certbot), documentado em
  `docs/deploy-vps.md`. `render.yaml` foi removido — Render não é mais o destino de deploy.
- **CI/CD:** GitHub Actions (`.github/workflows/ci.yml`) — jobs `api` (dotnet build+test) → `web` (pnpm lint+build) →
  `docker` (build da imagem) → `deploy` (só em push no `main` com os três anteriores verdes: SSH num usuário Linux
  restrito que só pode rodar `sudo /usr/local/bin/deploy-portal-gastos`, script com backup prévio, script SQL
  idempotente, troca de container e rollback automático em falha de health check).
- ESLint, Prettier, `.editorconfig`: **[Não identificado]**.

## 3. Arquitetura e estrutura da solução

### Visão geral [Fato]
```
portal_gastos/
├── api/                          Solução .NET (ApiPortalGastos.sln)
│   ├── ApiPortalGastos/          Web API: Controllers, Middlewares, Seguranca, Program.cs
│   ├── ApiPortalGastos.Application/  Servicos, Dtos, Abstracoes, Financas (regra de meses)
│   ├── ApiPortalGastos.Domain/   Entidades, Enum, Excecoes, Competencia
│   ├── ApiPortalGastos.Infra.Data/   EF Core (Contexto, Configuracoes, Migrations), BCrypt, Demo
│   ├── ApiPortalGastos.IoC/      Registro de dependências
│   ├── ApiPortalGastos.Tests/    xUnit (banco em memória)
│   └── sql/001_inicial.sql       Script SQL idempotente equivalente às migrations
├── web/                          SPA React + Vite + Tailwind
├── docs/deploy-vps.md             Guia do deploy na VPS (arquitetura, instalação, script de deploy, CI/CD)
├── .github/workflows/ci.yml       CI (api/web/docker) + CD (deploy via SSH, só no main)
└── package.json                  Scripts que orquestram api + web
```

### Camadas do backend e dependências entre projetos [Fato — `.csproj`]
```
ApiPortalGastos (Web) ──► IoC ──► Application ──► Domain
                                 └► Infra.Data ──► Application
Tests ──► Web, Application, Infra.Data
```
- **Domain** não referencia nenhum pacote.
- **Application** referencia `Microsoft.EntityFrameworkCore`: a abstração `IAppDbContext` expõe `DbSet<T>`
  e os serviços usam LINQ/EF (`Include`, `AsNoTracking`, `ToListAsync`) diretamente. **Não existe camada
  de repositórios** — isso é intencional na estrutura atual.
- **Infra.Data** implementa `IAppDbContext` (`AppDbContext`) e `IHasherDeSenha` (`HasherDeSenhaBCrypt`).
- `IGeradorDeToken` é implementado no projeto **Web** (`Seguranca/JwtConfig.cs` → `GeradorDeTokenJwt`).

A arquitetura é **em camadas com domínio rico** (entidades com construtores privados para o EF,
setters privados e métodos de validação). Não há agregados/repositórios/eventos de domínio formais.
**Preserve essa estrutura**: não introduza repositórios, MediatR/CQRS, AutoMapper, interfaces de serviço
ou novas camadas sem pedido explícito.

### Frontend [Fato]
```
web/src/
├── main.tsx            Entrada (StrictMode + MotionConfig reducedMotion="user")
├── App.tsx             Componente raiz: sessão, navegação por abas, mês selecionado, modais (~1630 linhas)
├── types.ts            Tipos do domínio no front
├── components/         Componentes de tela e modais (PascalCase.tsx)
├── hooks/              usePortalData, useModal, useLocalStorageState, useTheme, useMediaQuery...
└── lib/                api.ts (cliente HTTP + mapeamento), mockApi.ts, backup.ts, categories.ts, utils.ts, finance.ts, theme.ts, apiError.ts
```
- Sem roteador: a navegação é por estado (`BottomTabBar` no celular, `SideNav` no computador, tipo `MainView`); o backend faz fallback de rotas para
  `index.html` (`MapFallbackToFile`).
- Sem biblioteca de estado global: estado em `App.tsx` + hook `usePortalData`.
- `DashboardView` é carregado com `lazy()` (único `export default` em `components/`) para isolar o `recharts`.

## 4. Padrões de desenvolvimento backend [Fato, salvo indicação]

### Controllers (`api/ApiPortalGastos/Controllers`)
- `[ApiController]`, `[Route("api/<recurso>")]` com nomes de rota em português (`cartoes`, `meses`, `historico`).
- **Primary constructors** injetando o serviço concreto (`public class CartoesController(CartaoService cartoes)`).
- Controllers finos: uma linha por ação, delegando ao serviço e retornando `Ok(...)`/`NoContent()`.
- `[Authorize]` no nível da classe (exceto `AuthController`, que aplica por ação, e `InfoController`, público).
- Usuário atual: sempre `User.ObterUsuarioId()` (`Seguranca/JwtConfig.cs` → `ClaimsExtensions`).
- Toda ação recebe `CancellationToken ct` e repassa ao serviço.
- Rota de mês validada por regex: `{competencia:regex(^\d{4}-\d{2}$)}`.
- Comentários XML `/// <summary>` nas ações alimentam o Swagger (`GenerateDocumentationFile`).

### Serviços (`Application/Servicos`)
- Classes concretas, sem interface, com primary constructor recebendo `IAppDbContext` (e, no `AuthService`,
  `IHasherDeSenha`/`IGeradorDeToken`). Registradas como **Scoped** em `IoC/DependencyInjection.cs → AddApplication`.
- Métodos `async` com sufixo `Async` e `CancellationToken ct` como último parâmetro.
- **Toda consulta filtra por `UsuarioId`** (única exceção: `Financas/Compartilhamentos.cs`, ver "Dividir gastos" no item 6); buscar entidade de outro usuário resulta em `NaoEncontradoException`
  (padrão `ObterAsync(usuarioId, id, ct)` privado em `CartaoService`/`TagService`).
- Leituras usam `AsNoTracking()`; escritas carregam com tracking e chamam `SaveChangesAsync` uma vez.
- Operações de mês (`MesService`) **sempre devolvem o `MesDto` recalculado**; o front substitui o mês exibido.
- Exclusão de cartão/tag é **lógica** (`Inativar()`), com rota `.../restaurar` para desfazer.

### Entidades (`Domain/Entidades`)
- Herdam `EntityBase` (Id `Guid` gerado no domínio + `CriadoEm` UTC). Exceção: `CategoriaOculta` não herda
  (chave composta `UsuarioId + Categoria`).
- Construtor privado vazio comentado `// EF Core`; propriedades com `private set`.
- Validação no próprio domínio, lançando `RegraDeNegocioException` com mensagem em português para o usuário.
- Limites como constantes públicas (`NomeTamanhoMaximo`, `DescricaoTamanhoMaximo`, `NotaTamanhoMaximo`,
  `ItensMaximo`), reutilizadas pelas configurações EF.
- Coleções expostas como `IReadOnlyCollection<T>` sobre campo privado `_lista` (acesso por campo no EF).
- Entradas de alteração em records imutáveis (`DadosLancamento`, `DadosItem`).
- `Lancamento`/`ItemLancamento` só são criados via `MesFinanceiro` (construtores `internal`).

### DTOs (`Application/Dtos`)
- Um arquivo por área (`CartaoDtos.cs`, `MesDtos.cs`...), `sealed record`.
- Sufixos: `...Request` (entrada) e `...Dto` (saída). Mapeamento por **método estático `De(...)`** no próprio DTO
  (ex.: `CartaoDto.De(Cartao c)`) — não há AutoMapper.
- Validação de entrada com DataAnnotations e `ErrorMessage` em português; a resposta 400 é padronizada em
  `Program.cs` (`InvalidModelStateResponseFactory`).
- **Exceção deliberada:** `BackupDtos.cs` usa nomes de propriedades **em inglês** para manter compatibilidade com o
  formato `.json` de backup do front. Não traduzir.

### Erros
- Exceções de domínio (`Domain/Excecoes`) → HTTP em `Middlewares/TratadorDeExcecoes.cs`:
  `RegraDeNegocioException` 400, `NaoAutorizadoException` 401, `AcessoNegadoException` 403 (autenticado mas sem
  permissão — ex.: não-administrador chamando rota de admin), `NaoEncontradoException` 404,
  `ConflitoException` 409, `DbUpdateException` 409, demais 500.
- Respostas como **ProblemDetails**, mensagem para o usuário no campo `detail` (lido por `web/src/lib/api.ts`).

### Serialização
- Enums trafegam como **string** (`JsonStringEnumConverter`), ex.: `"GastoFixo"`. JSON em camelCase (padrão).

## 5. Acesso a dados e banco

- **Banco [Fato]:** PostgreSQL (Npgsql). Connection string `ConnectionStrings:PortalGastos` via user-secrets
  (`UserSecretsId = portal-de-gastos-api`) ou variável de ambiente; **nunca** em `appsettings`.
- `PostgresConfig.ParaFormatoNpgsql` converte URIs `postgres://...` (formato do Render) e força `SslMode=Require`.
- **Modo demo [Fato]:** `--ModoDemo=true` usa EF InMemory com dados de exemplo (`Infra.Data/Demo/DadosDemo.cs`);
  bloqueado fora de `Development`. Abre com 6 compras detectadas pendentes e os grupos Uber, iFood e Casa no mês atual.
- **Mapeamento [Fato]:** Fluent API em `Infra.Data/Configuracoes/Configuracoes.cs` (todas as configurações num
  arquivo, uma classe `<Entidade>Configuracao` por entidade), aplicadas por `ApplyConfigurationsFromAssembly`.
  - Tabelas em snake_case minúsculo (`usuarios`, `cartoes`, `meses`, `lancamentos`, `itens_lancamento`, `tags`,
    `categorias_ocultas`); colunas mantêm o nome C# (PascalCase, entre aspas no SQL).
  - `Id` sempre com `ValueGeneratedNever()` — **obrigatório** para novas entidades (o comentário no arquivo explica:
    sem isso o EF faz UPDATE em vez de INSERT ao adicionar filho a um mês já salvo).
  - `decimal` com precisão padrão `(12,2)` (`ConfigureConventions`); `PercentualCompartilhado` `(5,2)`.
  - Competência gravada como `char(7)` (`yyyy-MM`); enums como `int`.
  - FKs para `Cartao`/`Tag` com `DeleteBehavior.Restrict` (nunca apagados fisicamente); dados do usuário em `Cascade`.
  - Índice único `(UsuarioId, Competencia)` em `meses` e `Email` em `usuarios`.
- **Migrations [Fato]:** `Infra.Data/Migrations` (`Inicial`, `NotaDoMes`); `AppDbContextDesignTimeFactory` para o
  `dotnet ef`. Não são aplicadas automaticamente no deploy.
- `api/sql/001_inicial.sql` é um script **idempotente** que já contém as duas migrations.
  - **[Recomendação]** Ao criar uma migration (somente com autorização), manter esse script coerente.
    O comando usado para gerá-lo **[Não identificado]** (o formato sugere `dotnet ef migrations script --idempotent`).

## 6. Regras de negócio identificadas no código

Fonte principal: `api/ApiPortalGastos.Application/Financas/ResolvedorDeMeses.cs`, entidades do Domain e
`api/README.md` (seção "Regras de negócio" — ver inconsistências no item 11).

- **Competência:** formato `yyyy-MM`, anos 2000–2100 (`Domain/Competencia.cs`).
- **Meses em cadeia:** mês nunca editado **não existe no banco**; é derivado do anterior até o primeiro mês salvo.
  Na primeira escrita é "materializado" (`MesService.Materializar`) mantendo os mesmos IDs.
- **IDs derivados determinísticos:** `ResolvedorDeMeses.IdDerivado` = MD5 de `"{competencia}:{idOriginal}"`.
  O front pode editar lançamentos de mês ainda não salvo. **Não alterar esse algoritmo** sem plano de migração de dados.
- **O que é copiado para o mês seguinte:** parcelas em aberto (`CartaoCredito`/`Compartilhado` com
  `ParcelaAtual < TotalParcelas`, incrementando a parcela) e lançamentos **marcados `Recorrente`** de
  `GastoFixo` ou `Compartilhado`. Nada é copiado sem a marcação. Datas mantêm o dia, limitado ao último dia do mês.
- **Meses seguintes já salvos** (`Financas/PropagadorDeLancamentos.cs`): incluir, corrigir ou apagar um lançamento que continua
  leva a mudança às cópias deles, reconhecidas pelo ID derivado. Cópia editada ou apagada à mão não é tocada, e continuação
  que o usuário já lançou por conta própria não é duplicada. Espelhado em `mockApi.ts` (`propagate`).
- **Herdado em mês derivado:** reserva desejada (padrão 400) e % compartilhado (padrão 60). Salário derivado = 0.
  Anotação (`Nota`) não é herdada.
- **Saldo anterior** = `min(Entradas − Gastos do mês anterior, ReservaDesejada do anterior)`, sem somar o saldo herdado
  do próprio anterior; recalculado sempre. `SaldoAnteriorInformado` (digitado) substitui o cálculo só naquele mês.
- **Compartilhado:** no saldo entra só a parte do usuário (arredondada em centavos, `AwayFromZero`);
  no uso do cartão conta o valor cheio.
- **Lançamento:** descrição até 120; valor > 0; data dentro do mês; `CartaoCredito` exige cartão; `Receita` não aceita
  cartão; parcelamento só para `CartaoCredito` ou `Compartilhado` e **exige cartão**; `Recorrente` só para
  `GastoFixo`/`Compartilhado`.
- **Trocar a categoria ao editar:** o PUT do lançamento aceita `categoria` (vazia = continua na mesma) e valem as regras da nova. O ID não
  muda e as cópias nos meses seguintes já salvos acompanham, ou saem se a nova categoria não continua.
- **Agrupado:** até 200 itens; valor = soma dos itens; não pode ser parcelado; cada item pode ter tag e cartão
  próprios (vazio = vale o do grupo). Uso do cartão, conferência de fatura e filtro da busca contam **item a item** pelo cartão
  efetivo (`LancamentoResolvido.ParteNoCartao`; no front, `cardsOf`/`valueOnCard` em `lib/finance.ts`). Item de `Receita` não aceita
  cartão; `CartaoCredito` exige o do grupo.
- **Cartão:** nome até 60, limite ≥ 0, dia de fechamento 1–31 (**informativo** — não define fatura). Exclusão lógica.
  Novo vínculo só com cartão ativo do usuário; manter o vínculo atual é sempre permitido.
- **Tags:** por usuário; conta nova recebe `Tag.Sugestoes`; nome até 30, único entre ativas (case-insensitive);
  no máximo uma por lançamento; só tags ativas podem ser escolhidas (manter a atual é permitido); não alteram cálculos.
- **Categoria oculta:** a partir da competência escolhida, deixa de contar em totais, saldo, histórico e uso de cartão;
  lançamentos continuam salvos/copiados. Mostrar de novo apaga o registro.
- **Resetar mês:** apaga o mês salvo; ele volta a ser derivado.
- **Histórico:** 1–24 meses; meses iniciais sem movimento são omitidos.
- **Local da compra** (`Domain/LocalDaCompra.cs`, `lancamentos.Local`, `compras_detectadas.Local`): texto que o atalho do iPhone manda, uma informação por linha (rua e
  número, bairro, cidade); o CEP e o país são tirados. Opcional e nunca gera erro: um local estranho não pode custar o aviso da compra.
  - O atalho envia a compra e só depois a localização, num segundo `POST /api/capturas` igual; a duplicata completa o local que faltava.
  - Só existe no aviso **pendente**: ao incluir, o front o passa para o lançamento; ao tratar, a API o apaga do aviso (o desfazer devolve).
  - Não vai para parcelas, cópias e duplicados, não conta como edição da cópia (`PropagadorDeLancamentos`) e nunca é enviado à IA.
  - No PUT do lançamento: omitido = mantém; vazio = apaga. Itens de grupo não têm local.
- **Backup:** importação só em conta vazia, salvo `substituir=true` (409 caso contrário); limite de 10 MB. Leva meses (com saldo
  anterior informado e anotação; lançamentos com o local), cartões (inclusive removidos, com os finais usados nos avisos), tags, categorias escondidas e nomes da conciliação; o que faltar
  em arquivos antigos (tags, categorias escondidas, nomes) fica como está na conta. Não leva compras detectadas, a chave do atalho, as chaves de acesso nem a ligação de "Dividir gastos".
- **Alterar senha:** `PATCH /api/auth/senha` (usuário logado, sobre si mesmo) — exige a senha atual correta,
  mínimo 8 caracteres na nova e nova ≠ atual. Rate limit `"auth"`. Não invalida o JWT já emitido (sem lista de
  revogação: a sessão corrente continua válida até expirar).
- **Entrar sem senha / chave de acesso** (`ChaveDeAcessoService`, `Infra.Data/Seguranca/VerificadorFido2.cs`, tabela `chaves_de_acesso`): Face ID, Windows Hello etc.
  no lugar da senha, que **continua valendo**. Só a chave pública e o nome do aparelho ficam no banco; a biometria nunca sai do aparelho.
  - Ativar pede a senha, dispensada até 10 minutos depois de entrar (claim `iat`; é o caso do convite). Até 10 aparelhos por conta.
  - Cada pedido vale uma vez e por 5 minutos (`PedidosDeChaveDeAcesso`, na memória). O pedido de entrada não diz de quem é a chave, e toda
    recusa tem a mesma mensagem.
  - As chaves valem só para `ChaveDeAcesso:Dominio`: **mudar o domínio invalida todas** (cada pessoa ativa de novo).
  - Redefinir a senha pela tela Usuários remove as chaves da conta; trocar a própria senha não.
- **Dividir gastos** (`CompartilhamentoService`, `Financas/Compartilhamentos.cs`, tabela `compartilhamentos`): o convidado vê os `Compartilhado` do dono e a parte dele
  (100% − percentual do dono) conta nos gastos dele. **Nada é copiado**: o banco guarda só a ligação (dono, convidado, início e fim).
  - A parte recebida (`MesResolvido.Recebido`) entra em `Gastos`, saldo anterior, histórico, Insights, busca e "Pergunte ao app". Não entra em `Lancamentos`,
    totais por categoria do mês, uso de cartão, conferência de fatura nem backup. Quem não divide com ninguém tem resultado idêntico.
  - Só saem nome, data, valor, parcela, itens e se repete: **cartão, tag e local nunca**. O convidado só vê; o que o dono recebe de outra pessoa não passa adiante.
  - Uma pessoa por vez em cada direção (podem ser os dois sentidos). Código de 8 caracteres, uso único, 24 h; inexistente, vencido e usado têm a mesma mensagem.
  - Vale do mês em que aceita (horário de Brasília) até o mês em que um dos dois para; os meses anteriores continuam. Parar no mesmo mês apaga a ligação.
  - Corrigir um mês antigo já dividido muda também o do convidado. Esconder a seção não esconde dele. Excluir uma das contas apaga a ligação.
- **Administração de usuários** (`UsuarioAdminService`, `Controllers/UsuariosController.cs`): só quem é
  administrador acessa.
  - Administrador = campo `Administrador` do usuário **ou** e-mail presente em `Admin__Emails` (config, separado
    por vírgula/`;`) — `AdministradoresConfig.EhAdministrador`. A config cobre admins "de fábrica" sem precisar
    de uma migration de dados.
  - `POST /api/auth/registrar` agora exige **ser administrador** (antes bastava estar logado) e recebe o flag
    `Administrador` da conta nova.
  - `GET /api/usuarios`: lista contas (sem senha). `POST /api/usuarios/{id}/redefinir-senha`: gera senha
    temporária aleatória, devolvida **só na resposta** (nunca fica logada/guardada em texto puro).
    `DELETE /api/usuarios/{id}`: apaga a conta e todos os dados (cascata); não permite apagar a si mesmo nem
    outro administrador.
  - Acesso negado para não-administrador → `AcessoNegadoException` → **403** (nova no `TratadorDeExcecoes`;
    diferente de `NaoAutorizadoException` → 401, que é "sem sessão válida").
- **Conferência de fatura** (`FaturaService`, `Financas/Faturas/*`): `POST /api/faturas/analisar` compara uma
  fatura (CSV Nubank/C6 — total lido do próprio arquivo; PDF Santander; outro PDF por leitura genérica, que exige
  `totalInformado` quando a soma não bate) com os lançamentos do cartão no mês escolhido **e no anterior**.
  **Só confere — não grava nada.** Reconhece compras somadas em um lançamento/grupo (consolidado ou parcial, com
  a diferença). Comparação de nome usa os vínculos salvos (`Apelidos`) e os encontrados na própria conferência.
  **Valor diferente** (último passo, só para compra à vista que sobrou): mesma loja no mesmo cartão, anotada até 7 dias
  antes ou depois e com diferença de até 25% do valor da fatura → `Possivel` com motivo "Valor diferente." e o
  lançamento (ou item) apontado; antes virava pendente e seria incluída em dobro.
- **Apelidos** (`ApelidoService`): vínculo persistente `descricao da fatura → nome usado no app` (+ categoria/tag
  opcionais, + `ignorar`), um por loja (normaliza removendo acento/número/`*`/`#`), vale para todos os cartões da
  conta. `GET/PUT /api/apelidos`, `DELETE /api/apelidos/{id}` (não altera lançamentos já lançados). Não entram no
  backup.
- **Compras detectadas / captura via iPhone** (`CapturaService`, `ChaveDeCapturaService`,
  `Financas/Captura/LeitorDeNotificacaoBancaria.cs`):
  - `POST /api/capturas` — **sem cookie/login**; autenticado só pelo header `X-Chave-Captura`. Pensado pro atalho
    de notificação do iPhone: recebe o texto bruto da notificação do banco, reconhece se é uma compra conhecida
    (senão ignora, não guarda lixo) e cria um **aviso** — nunca lança uma transação sozinho. Rate limit dedicado
    `"captura"` (60/min por IP — mais alto que `"auth"` porque é uma chamada por compra, não por tentativa de
    login; o limite existe só pra conter abuso de uma chave vazada).
  - Chave: `GET/POST/DELETE /api/chave-de-captura` — só o **hash SHA-256** fica salvo; o texto da chave só volta
    na resposta de criação (igual ao padrão de senha temporária).
  - `GET /api/compras-detectadas`: avisos pendentes + tratados nos últimos 7 dias. O usuário decide manualmente
    (`.../incluida`, `.../descartada`, `.../pendente` — só muda o status do aviso); o lançamento em si é criado
    pelo fluxo normal de novo lançamento, não por esse endpoint.
  - **Qual cartão foi usado** (`IdentificacaoDeCartao`, tabela `identificacoes_de_cartao`): cada cartão guarda como o banco o chama nos
    avisos — os 4 últimos dígitos ou, se o banco não os informa (Itaú), o nome (`CompraDetectada.NomeDoCartao`). Até 10 por cartão, cada
    uma em um cartão só; mais de 4 dígitos é recusado, para nunca guardar o número completo. Quem compara é o front (`lib/cardIdentity.ts`).
    - `PUT /api/cartoes/{id}/identificacoes`: aprende quando o usuário escolhe o cartão no aviso; se era de outro cartão, **passa** para este.
    - No cadastro (`CartaoRequest.Identificacoes`): omitido = mantém, lista vazia = apaga; a de outro cartão ativo é recusada.
    - A memória antiga de cada aparelho (`portal_gastos_cartao_por_final`) vai para a conta ao abrir o app.
- **Pergunte ao app** (`PerguntaService`, `Infra.Data/Ia/InterpretadorGemini.cs`): `POST /api/perguntas`. A IA (Gemini, por HTTP, sem
  pacote) **só transforma a pergunta em filtros**; quem procura e soma é a `BuscaService.FiltrarAsync` e quem escreve a frase é o front.
  - Para a IA vão **somente** a pergunta, a data e os nomes das tags ativas (`store: false`). Nunca lançamentos, valores, cartões ou a
    pergunta anterior: cartão e continuação da conversa são resolvidos em `PerguntaService`. O plano gratuito permite ao Google usar o que
    recebe, e a tela avisa isso: ao mudar o que é enviado ou o plano, ajustar o aviso no `AskModal`.
  - Nada é gravado e o texto da pergunta nunca vai para o log. Sem `Gemini:Chave`, o recurso fica escondido.
  - **Medidor** (`MedidorDePerguntas`, singleton): perguntas do dia somando todas as contas, com o limite `Gemini:LimiteDiario` (500). O dia
    vira à meia-noite da Califórnia, como a cota do Google. Fica só na memória: reiniciar a API zera. O administrador vê sempre; os
    demais, a partir de 80%.
  - Falha ou cota esgotada → `ServicoIndisponivelException` → **503** com mensagem que indica a busca da lupa.

Ao alterar qualquer regra acima, verifique **todos** os pontos de impacto: Domain, `ResolvedorDeMeses`,
serviços, `web/src/lib/mockApi.ts` (item 8), `web/src/lib/categories.ts`, testes e `api/README.md`.

## 7. Autenticação e autorização [Fato]

- JWT HS256 (`Seguranca/JwtConfig.cs`), claims `sub`, `email`, `name`; validade `Jwt:ExpiracaoHoras` (24 h).
- `Jwt:Chave` com no mínimo 32 bytes — a API **falha na subida** se não houver. Em dev vem de
  `appsettings.Development.json`; em produção de `Jwt__Chave` (gerada pelo Render). Não reutilizar a chave de dev.
- O token vai em **cookie httpOnly** `portal_gastos_token` (nunca no corpo da resposta de login); o header
  `Authorization: Bearer` também é aceito (Swagger/scripts). Cookie: dev `Lax` sem `Secure`; demais ambientes
  `SameSite=None; Secure`.
- Rate limiting: `"auth"` (10 req/min por IP, aplicado no `AuthController` inteiro, inclui `/eu`) e
  `"captura"` (60 req/min por IP, só em `POST /api/capturas` — ver item 6), `"perguntas"` (10 req/min por usuário) e
  `"compartilhamento"` (10 req/min por usuário, em conferir e aceitar código).
- Autorização é majoritariamente "autenticado", com isolamento de dados por `UsuarioId` nos serviços. **Exceção:**
  desde a administração de usuários (item 6), existe o papel **administrador** (`AdministradoresConfig` — campo
  do usuário ou `Admin__Emails`), checado nos serviços/controllers específicos (`UsuariosController`,
  registro de conta nova), não por um atributo de autorização genérico.
- `POST /api/capturas` é a única rota autenticada **sem** o cookie de sessão/JWT — usa `X-Chave-Captura` própria
  (hash SHA-256, ver item 6), pensada para ser chamada por um atalho externo (iPhone), não pelo front.
- Front e API são servidos na **mesma origem** em produção (Dockerfile copia `web/dist` para `wwwroot`) —
  decisão proposital para evitar bloqueio de cookie de terceiros (Safari/iOS). Não separar sem reavaliar o cookie.
- Login retorna a mesma mensagem para e-mail inexistente e senha errada (não revelar contas existentes).
- No front, a sessão (sem token) fica no localStorage `portal_gastos_auth`; um 401 fora de login/registro desloga.

## 8. Padrões de desenvolvimento frontend [Fato, salvo indicação]

- Componentes funcionais com **named exports** (`export function Nome`), arquivos `PascalCase.tsx`; hooks `useX.ts`.
- **Toda chamada HTTP passa por `web/src/lib/api.ts`**, que também converte nomes da API (português) para o modelo
  do front (inglês). Ex.: `GastoFixo ↔ fixed`, `descricao ↔ description`. Ao mudar um DTO, atualizar as
  interfaces `...Dto` e as funções `toX`/`fromDraft` nesse arquivo.
- **Modo offline (`pnpm dev:mock`)**: `web/src/lib/mockApi.ts` **reimplementa as regras da API** no navegador
  (localStorage `portal_gastos_mock`). O cabeçalho do arquivo exige: *"se mudar uma regra lá, mude aqui também"*.
  Qualquer mudança de regra/endpoint deve ser replicada ali (contrato `PortalApi = typeof httpApi`).
- Configuração por categoria (rótulo, cor, ícone, cartão obrigatório/opcional, parcelas, recorrência) centralizada em
  `web/src/lib/categories.ts` — deve refletir as regras do Domain.
- Erros: `ApiError` com a mensagem do `detail`; o hook `usePortalData` exibe via `toast` (sonner) e retorna `null`.
- Modais: usar `ModalShell` + `useModal` (Esc, foco preso, trava de scroll, devolução de foco); folha inferior no celular.
- **Temas claro e escuro** (destaque índigo nos dois; claro com fundos levemente azulados, escuro com fundo quase preto neutro). Os
  valores ficam **só** em `web/src/index.css` (`:root` = claro, `:root[data-theme='dark']` = escuro) e viram classes em
  `tailwind.config.js`: `canvas`/`surface`/`raised`, `line` (divisória), `edge` (borda de campo), `ink`/`soft`/`muted`
  (texto), `accent`/`accent-solid` (botão, sempre com `on-accent`), `ok`/`warn`/`bad`/`info` e `cat-*` (categorias).
  Não usar cor fixa (`text-white`, `bg-gray-*`, hexadecimal) nas telas: quebra um dos modos e o teste acusa.
  Exceção: desenhos dos cartões (`CardThumb`/`cardBrand`).
- **Escolha de tema**: Mais → Tema (Claro, Escuro, Auto), em `lib/theme.ts` + `hooks/useTheme.ts`, salva por aparelho
  no localStorage `portal_gastos_tema` (padrão `dark`; `auto` segue o aparelho). O script no `index.html` repete a regra antes
  da primeira pintura: ao mudar um, mudar o outro (e as cores de `THEME_COLOR`/`manifest.json`).
- **Ver e editar lançamento**: tocar na linha abre o `TransactionModal` (resumo com Editar, Duplicar e Excluir); tocar num item de grupo já abre
  a edição dele. Cartão, PIX e Extras são separados por dia (`byDay` em `categories.ts`). O formulário é um só (`TransactionForm`), com
  `CategoryPicker`, `CardPicker` e `TagPicker` em botões (`ChipStrip`, no máximo duas linhas; "Ver todas" abre uma caixa de altura fixa com
  busca). Sair com mudança não salva pergunta antes (`useDiscardGuard`).
- **Navegação**: Início, Cartões, Dashboard e Mais (`MoreModal`: tags, backup, tema, porquinho, conta). Abaixo de 1024px, barra de baixo
  (`BottomTabBar`); a partir daí, menu lateral (`SideNav`). As duas recebem as mesmas props. A largura é decidida em `useMediaQuery`
  (`WIDE_SCREEN`), igual ao `lg` do Tailwind. Tocar no nome do mês abre os 12 meses (`MonthPickerModal`).
- **Início**: lançamentos por categoria (`Section`) ou por dia (`DayList` + `lib/dayEntries.ts`, que separa os grupos em itens); no celular a
  escolha fica por aparelho em `portal_gastos_lista_por_dia`. No computador, as categorias (`CategoryButton`) ficam à esquerda e a
  escolhida abre no painel da direita.
- **Cartões** (`CardsView`): fatura do mês de cada cartão, compras dele e entrada para "Conferir fatura" (não tem aba própria; a lista tem "Conferir faturas", para enviar as de todos de uma vez). Cadastro e edição no
  `CardModal`, um cartão por vez. O uso do limite aparece só aqui, não no Dashboard.
- **Ícone do sistema**: `web/public/icone.svg` (usado na aba e, por `AppLogo`, dentro do app). Os PNG (`favicon-32`, `icon-180/192/512`) são o
  mesmo desenho: ao mudar um, gerar os outros e subir o `?v=` no `index.html`.
- **Novo lançamento** só pelo "+" da barra de baixo (ou o botão do menu lateral) e pelo "Adicionar em…" de cada seção: não repetir o botão no topo.
- **Animações** em `index.css`: usar `backwards` nas de entrada (transform que sobra prende as janelas fixas dentro do elemento) e respeitar
  `prefers-reduced-motion`.
- **Porquinho** (`Pig.tsx`, `Confetti.tsx`, `lib/pig.ts`): só visual, comenta o que mudou no mês. As frases brincam com a compra, nunca com a
  pessoa. Liga e desliga em Mais, por aparelho (`portal_gastos_porquinho`, padrão ligado); desligado, também não há confete.
- **Gastos fixos pedem só o dia** (`dayOnly` em `categories.ts`, `DayInput`): é só tela; a API continua recebendo e guardando a data
  completa, usada na ordem, no Dashboard, nas cópias dos meses e na conferência de fatura.
- Combinar classes com `cn()` (`lib/utils.ts`). Cores de categoria escolhidas em `categories.ts`
  (os comentários registram motivos de contraste/daltonismo — respeitar).
- Acessibilidade presente no código: `reducedMotion="user"`, alvos de 44px, contraste documentado nas cores.
- Valores monetários: `formatCurrency` (pt-BR/BRL) e `CurrencyInput` (digitação estilo calculadora).
- Chaves de localStorage prefixadas com `portal_gastos_`. A chave legada `portal_gastos_data` só é **lida**
  (migração para a conta), nunca apagada.
- Alias `@/` configurado (`vite.config.ts`/`tsconfig.json`), mas o código usa imports relativos.
- `vite.config.ts` contém comentário "Do not modify" sobre HMR/`DISABLE_HMR` (herança de template) — não alterar.
- Fontes carregadas do Google Fonts via `@import` em `src/index.css` (Inter, Outfit, JetBrains Mono).
- Inputs com `font-size` forçado a 16px em `@media (pointer: coarse)` (`!important`, por cima das classes do
  Tailwind) — evita o zoom automático do Safari/iPhone ao focar um campo. Não usar `maximum-scale`/
  `user-scalable=no` no viewport pra "resolver" isso: bloquearia o zoom por pinça (acessibilidade).
- **Conferência de fatura**: `ReconcileView` escolhe entre `ReconcileUpload` (envio), `ReconcileOverview` (resultado) e
  `ReconcileLinks` (vínculos). O resultado é **uma tela só** para uma ou várias faturas: resumo com uma linha por cartão
  (tocar filtra), abas Resolver / Conferidas (com os estornos) / Só no app (`ReconcileOnlyInApp`, avisa o que parece
  repetido e permite excluir) e gráficos recolhidos (`ReconcileCharts`). Dá para marcar compras de cartões diferentes e
  incluir juntas (`ReconcileReviewModal`; num grupo só, o item de outro cartão leva o cartão dele). Trocar as faturas
  pede confirmação (`ReconcileSwapModal`). Partes: `ReconcileEntryCard`, `ReconcileLinkModal`, hook `useReconciliation`,
  `lib/reconcile.ts`/`reconcileOverview.ts`/`invoiceFile.ts`. As gravações (incluir, completar grupo, atualizar valor,
  excluir) ficam em `components/reconcileActions.ts`, usam as rotas normais de lançamento e têm Desfazer, que volta
  junto as respostas e os vínculos. Testes: `web/tests/reconcile.test.mjs`.
- **Compras detectadas**: `DetectedPurchasesModal`, `CaptureKeySettings` (gerar/revogar a chave do atalho do
  iPhone), hooks `useDetectedPurchases`/`useDetectedMatches`, `lib/detectedMatch.ts`.
  **Somar em grupo** (só front; grava pelo PUT normal do lançamento): em Vincular dá para escolher um agrupado do mês e a compra entra como
  mais um item (`AddToGroupModal`). Com "Lembrar esta loja" o vínculo (apelido) aponta o grupo e as próximas somam com um toque.
  Grupo que se repete sempre pede confirmação e fica fora do "Resolver prontas", porque o item também vai para os próximos meses. Itens não
  guardam o local. O Desfazer acha o item pelo conteúdo (os IDs dos itens mudam a cada gravação) e desfaz o vínculo criado junto.
  O local (`PlaceRow`, `lib/place.ts`) aparece na compra aberta e no resumo do lançamento; o mapa só abre no toque (link do Mapas da Apple).
  O passo a passo do atalho é o `ShortcutGuide`, com telas do iPhone **desenhadas em código** (`IphoneScreen.tsx`, cores
  `ios-*` em `index.css`; só ilustração). O gatilho de notificação existe a partir do iOS 27; se a Apple mudar nomes ou
  telas, ajustar texto e desenho juntos.
- **Pergunte ao app**: `AskModal` (aberto pela busca da lupa, só se `api.getAskStatus()` disser que está disponível), `lib/question.ts` (frase, resumo e sugestões) e
  `lib/questionReader.ts` (leitor simples, sem IA, usado **só** pelo modo offline). A conversa some ao fechar.
- **Entrar sem senha**: `lib/passkey.ts` (conversa com o navegador e o que o aparelho lembra), `usePasskey`, `AccessKeysModal` (Mais) e `AccessKeyInvite` (convite depois
  do login com senha, uma vez por aparelho e só depois de fechar "Configurar o mês"). Guarda no aparelho só o primeiro nome e o identificador da chave
  (`portal_gastos_entrar_sem_senha`), que não são segredo. Não existe no modo offline.
- **Dividir gastos**: `SharingModal` (só em Mais) e `ReceivedSection` (card "Dividido com…", logo abaixo de Compartilhados; também na lista por dia). Os recebidos ficam em
  `MonthView.received`, **fora de `transactions`**: conta nova feita no front sobre os lançamentos precisa somá-los (como `estimates.ts` e `forecast.ts`).
- **Administração de usuários**: `UsersModal.tsx` (só visível/útil para quem é administrador).
- **Alterar senha**: `ChangePasswordModal.tsx` — inclui medidor de força de senha (feedback visual local, não
  bloqueia envio; a única validação que bloqueia é o mínimo de 8 caracteres do backend).
- `ForecastPanel.tsx` + `lib/forecast.ts`: projeção/previsão no Dashboard.
- `useInactivityLogout.ts`: logout automático por inatividade.

## 9. Convenções de nomenclatura

| Contexto | Convenção [Fato] |
|---|---|
| C# — classes, métodos, propriedades, namespaces, pastas | Português, PascalCase (`MesService`, `ObterAsync`, `Servicos/`, `Excecoes/`) |
| C# — termos técnicos | Mantidos em inglês quando consagrados: `Controller`, `Service`, `Dto`, `Request`, `EntityBase`, `DbContext` |
| C# — campos privados | `_camelCase` |
| C# — métodos assíncronos | Sufixo `Async` |
| Rotas HTTP | Português, minúsculas, hífen (`categorias-ocultas`) |
| Tabelas | snake_case minúsculo em português |
| Testes | Classe `<Assunto>Tests`; métodos em português `snake_case` descritivo (`Gasto_fixo_sem_marcar_recorrente_nao_e_copiado`) |
| TS — tipos/modelo do front | Inglês (`Transaction`, `MonthView`, `monthKey`) |
| TS — Insights | **Português** (`Tendencia`, `gastosPorTag`) — exceção existente |
| TS — comentários e textos de UI | Português |

[Recomendação] Siga a convenção predominante de cada área ao criar código novo; não renomeie código existente.

## 10. Testes e validação

- **Backend [Fato]:** `api/ApiPortalGastos.Tests`, 435 casos (contagem do `dotnet test`, já expandindo
  `[Theory]`/`[InlineData]`) — `pnpm test` ou
  `dotnet test api/ApiPortalGastos.sln`. Não exigem PostgreSQL:
  - Testes de serviço: `Ambiente` cria um banco InMemory por teste e `NovoContexto()` simula requisições novas;
    fakes `HasherFalso`, `GeradorDeTokenFalso` e `InterpretadorFalso` (a `ApiFactory` também o usa: teste nunca chama a IA de verdade).
  - Testes HTTP: `ApiFactory : WebApplicationFactory<Program>` sobe a API real com InMemory, ambiente `Development`.
    `ApiHttpTests` garante o contrato JSON consumido por `web/src/lib/api.ts`.
  - Organização por funcionalidade (um arquivo por regra/feature: `TagsTests`, `ResetarMesTests`...).
- **Frontend [Fato]:** só as estimativas (`web/src/lib/estimates.ts`, usadas pelo Dashboard e pelo "Posso comprar?"), as tarefas da
  anotação do mês (`note.ts`), o visual dos cartões (`cardBrand.ts`), a busca (`search.ts`), as perguntas (`question.ts`/`questionReader.ts`), o porquinho (`pig.ts`), a lista por dia (`dayEntries.ts`), o local da compra (`place.ts`), a chave de acesso (`passkey.ts`), o "Dividir gastos" no modo offline (`sharing.test.mjs`) e os temas (`theme.test.mjs`: contraste nos dois modos, nenhuma cor fixa nas telas) têm testes automatizados em `web/tests/`: `pnpm test:web` (executor do Node, sem dependência extra; também roda em `pnpm test`, mas ainda não no CI).
  No restante, validar com `pnpm lint` (= `tsc --noEmit`) e `pnpm --dir web build`.
- **Build completo:** `pnpm build` (front + `dotnet build`).
- Limitação [Fato]: o provider InMemory não valida constraints relacionais/SQL do PostgreSQL; mudanças de mapeamento
  não são cobertas pelos testes.
- [Recomendação] Para mudança de regra: adicionar/ajustar teste no arquivo da feature, rodar `pnpm test` e
  `pnpm lint`, e validar manualmente o modo mock se `mockApi.ts` foi alterado.

## 11. Inconsistências e pontos de atenção identificados

Registradas para conhecimento — **não corrigir sem solicitação**.

1. **MySQL × PostgreSQL:** o código usa PostgreSQL, mas `README.md` (raiz: "API: .NET 8 + MySQL", pré-requisito
   "MySQL 8", "sem .NET nem MySQL") e comentários em `Infra.Data/Demo/DadosDemo.cs`, `Tests/Ambiente.cs`,
   `Tests/ApiHttpTests.cs` e `web/src/lib/mockApi.ts` ainda citam MySQL. A fonte correta é `api/README.md` + código.
2. **Front e API em "domínios diferentes":** comentários em `Seguranca/CookieDeAutenticacao.cs`, no bloco CORS de
   `Program.cs` e em `web/src/lib/api.ts` (`BASE_URL`, `credentials`) descrevem o modelo antigo; o deploy atual
   (`render.yaml`, `Dockerfile`, `api/README.md`) é mesma origem.
3. **Recorrência de gasto fixo:** o último commit tornou `GastoFixo` copiado **somente** se `Recorrente`. Ainda dizem
   o contrário: XML doc de `CategoriaLancamento.GastoFixo` ("copiado para os meses seguintes"), `api/README.md`
   ("gastos fixos e parcelas em aberto copiados"), `web/src/types.ts` (`recurring`: "Só compartilhados") e
   `BackupDtos.LancamentoBackup.Recurring` ("Compartilhado que se repete").
4. **Parcelamento:** `api/README.md` diz "só crédito pode ser parcelado"; o Domain também permite `Compartilhado`
   (com cartão).
5. `MesesController.Atualizar` documenta só "salário e/ou reserva", mas o PATCH também altera % compartilhado,
   saldo anterior informado e nota.
6. *(Resolvido: o backup agora considera e leva as categorias escondidas.)*
7. `App.tsx` traz cabeçalho `SPDX-License-Identifier: Apache-2.0` e `vite.config.ts` menciona "AI Studio" — resquícios
   do template de origem. Licença do projeto **[Não identificada]** (não há arquivo `LICENSE`).
8. `App.tsx` concentra muita responsabilidade (~1630 linhas); `mockApi.ts` (~1100 linhas) duplica regras do backend —
   risco de divergência entre os modos.

## 12. Documentação de referência

- **[Fato]** `docs/deploy-vps.md` existe e é a referência de infraestrutura/deploy (não de regra de negócio).
  Não existe `docs/referencias/` no repositório. As referências de negócio hoje são: `api/README.md` (rotas,
  configuração, regras), `README.md` (execução), comentários XML do Domain/Application e os testes (que
  descrevem o comportamento esperado).
- Se `docs/referencias/` for criado (PDFs, Word, Excel, formulários, materiais de setores):
  1. Antes de implementar ou alterar regra de negócio, procurar ali documentos relacionados ao tema e lê-los.
  2. Citar no plano qual documento embasa a regra e apontar divergências entre documento e código, **sem decidir
     sozinho** qual prevalece — perguntar ao usuário.
  3. **Nunca alterar, mover, renomear ou converter** os arquivos originais; anotações vão em arquivo separado,
     somente com autorização.
  4. Arquivos binários que não puderem ser lidos devem ser informados como não consultados.
- Ordem de consulta sugerida: documentos de referência (se houver) → testes → código do Domain/`ResolvedorDeMeses`
  → `api/README.md`. Em conflito entre README e código, o comportamento real é o do código/testes (ver item 11).

## 13. Particularidades técnicas e cuidados

- **Comandos úteis (raiz):** `pnpm dev` (API :5117 + web :3000), `pnpm dev:demo` (API InMemory),
  `pnpm dev:mock` (só front), `pnpm build`, `pnpm lint`, `pnpm test`. Swagger: `http://localhost:5117/swagger` (só dev).
- O proxy do Vite repassa `/api` para `API_URL` ou `http://localhost:5117`.
- `/api/info` é público e é usado como health check (script de deploy da VPS, ver `docs/deploy-vps.md`); não
  proteger com `[Authorize]`.
- Pipeline de `Program.cs`: `MapControllers` vem antes de `UseStaticFiles`/`MapFallbackToFile`; manter rotas de API
  sob `/api` para não colidir com o fallback da SPA.
- Em produção há `UseForwardedHeaders` com `KnownNetworks/KnownProxies` limpos (proxy reverso Nginx na própria
  VPS, ver `docs/deploy-vps.md`) + HSTS + HTTPS redirect.
- Novo serviço: registrar em `IoC/DependencyInjection.cs → AddApplication` (Scoped).
- Nova entidade: `EntityBase` + construtor privado `// EF Core` + configuração em `Configuracoes.cs` com
  `ValueGeneratedNever()` + `DbSet` em `IAppDbContext` **e** `AppDbContext` + migration (somente com autorização).
- Novo campo em lançamento/mês: propagar por Domain → `ResolvedorDeMeses` (derivação/materialização) → DTO →
  `BackupService`/`BackupDtos` (se fizer parte do backup) → `web/src/lib/api.ts` → `web/src/types.ts` →
  `mockApi.ts` → testes → `api/README.md`.
- Valores monetários são `decimal` no backend (12,2) e `number` no front; arredondamento de compartilhado em centavos.
- Segredos: connection string e `Jwt:Chave` de produção nunca no repositório (`.gitignore` cobre `.env*` e
  `appsettings.*.local.json`).
