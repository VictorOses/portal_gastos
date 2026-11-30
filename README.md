# Portal de Gastos

Controle financeiro pessoal: gastos fixos, cartão de crédito (com parcelas), PIX, gastos do dia a dia,
entradas extras, reserva mensal e dashboards.

```
portal-de-gastos/
├── web/          Front-end: React + Vite + Tailwind
├── api/          API: .NET 8 + MySQL (login JWT e regras de negócio) — ver api/README.md
└── package.json  Scripts para rodar os dois juntos
```

## Pré-requisitos

Node.js 22+, pnpm, .NET SDK 8+ e MySQL 8.

## Primeira vez

```bash
pnpm install:all
```

Instala as dependências da raiz e do front e as ferramentas da API. Depois configure o banco
(uma vez só) seguindo a seção **"Primeira vez"** de [api/README.md](api/README.md).

## Rodar

```bash
pnpm dev
```

Sobe a API e o front juntos no mesmo terminal (logs com prefixo `[api]` e `[web]`; `Ctrl+C` encerra os dois).

- App: http://localhost:3000
- Swagger da API: http://localhost:5117/swagger

O front repassa as chamadas `/api` para a API (outro endereço: variável `API_URL`).

### Só o front, sem API (modo offline)

```bash
pnpm dev:mock
```

O próprio navegador simula a API (mesmas regras), sem .NET nem MySQL. Os dados ficam salvos **neste
navegador** (chave `portal_gastos_mock` do localStorage) e o app mostra o selo **Offline**.
Login: **demo@portal.com** / **demo123** (há um botão para preencher) ou crie uma conta.

### Sem MySQL, mas com a API (modo demonstração)

```bash
pnpm dev:demo
```

A API usa um banco **em memória** já com dados de exemplo. Login: **demo@portal.com** / **demo123**
(ou crie outra conta). Tudo some quando a API é desligada — serve para testar as telas.

### Outros scripts (na raiz)

| Script | O quê |
|---|---|
| `pnpm dev:api` / `pnpm dev:web` | Sobe só um dos dois |
| `pnpm build` | Build do front e da API |
| `pnpm lint` | Checagem de tipos do front |
| `pnpm test` | Testes da API |

### Dados da versão antiga

Se você usou o app antes da API, os dados ficaram salvos no navegador. Ao entrar, um aviso oferece
**Enviar para minha conta** (também disponível em **Backup**). Os dados do navegador não são apagados.
