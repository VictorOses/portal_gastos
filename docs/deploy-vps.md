# Deploy em VPS (Ubuntu + Docker + PostgreSQL + Nginx)

Guia do deploy do Portal de Gastos em um servidor próprio (VPS), alternativo ao Render (`render.yaml`).
Registra o **processo** e as decisões técnicas. Dados específicos do servidor (IP, nomes de usuário,
nome do banco, senhas) **não** ficam neste arquivo — o repositório é público.

Placeholders usados abaixo:

| Placeholder | Significado |
|---|---|
| `SEU_DOMINIO` | Domínio do sistema (ex.: `exemplo.com.br`) |
| `IP_DO_SERVIDOR` | IPv4 público do VPS |
| `SEU_USUARIO` | Usuário Linux usado no servidor |
| `NOME_DO_BANCO` / `USUARIO_DO_BANCO` | Banco e usuário (role) do PostgreSQL da aplicação |

## Status atual (atualizado em 2026-11-30)

- **Em produção**, com domínio próprio e HTTPS (certificado Let's Encrypt com renovação automática).
- Primeiro usuário criado direto no banco (seção 2.8); login testado pelo navegador.
- **CI** ativo no GitHub Actions e verde (seção 4).
- **Deploy** por script com backup, health check e rollback (seção 3), já usado para publicar uma versão vinda do Git.
- Build do front com **Node.js 24 LTS** (o Node 20 saiu de suporte em abril/2026).
- Reboot testado: todos os serviços e o container voltam sozinhos.
- Próximo passo: **backup automático do banco** (seção 7).

---

## 1. Arquitetura

```
 Navegador
    │  https://SEU_DOMINIO  (443, TLS)
    ▼
┌──────────────────────── VPS (Ubuntu 24.04) ────────────────────────┐
│  UFW: libera só 22 (SSH), 80 (HTTP) e 443 (HTTPS)                   │
│    │                                                                │
│    ▼                                                                │
│  Nginx — proxy reverso + certificado Let's Encrypt (Certbot)        │
│    │  HTTP para 127.0.0.1:8080 (tráfego interno)                    │
│    ▼                                                                │
│  Container Docker "portal-gastos" (--network host)                  │
│    └─ API .NET 8 + front React (wwwroot), mesma origem              │
│    │  localhost:5432                                                │
│    ▼                                                                │
│  PostgreSQL 16 — escuta só em localhost                             │
└─────────────────────────────────────────────────────────────────────┘
```

Decisões:

- **Só o proxy fica exposto.** Banco (5432) e API (8080) não são liberados no firewall.
- **HTTPS é obrigatório.** Fora de `Development`, o cookie de sessão é `Secure`
  (`api/ApiPortalGastos/Seguranca/CookieDeAutenticacao.cs`) e a API força HTTPS; em HTTP puro o login não funciona.
- **Terminação TLS no Nginx.** O Nginx cuida do certificado; a API recebe HTTP local e sabe o protocolo
  original pelo cabeçalho `X-Forwarded-Proto` (`UseForwardedHeaders` em `Program.cs`).
- **Front e API na mesma origem** (o `Dockerfile` copia o build do Vite para `wwwroot/`), como no Render.
- **`--network host`** no container: `localhost` dentro dele é o próprio servidor, onde está o PostgreSQL,
  sem precisar abrir o banco para a rede do Docker.
- **Segredos fora do código**, em `/etc/portal-gastos.env` (permissão 600).

---

## 2. Instalação passo a passo

### 2.1 Firewall (UFW)

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

### 2.2 PostgreSQL

```bash
sudo apt update && sudo apt install -y postgresql
openssl rand -hex 24          # senha do banco (hex evita caracteres que quebram a connection string)
sudo -u postgres psql
```

```sql
CREATE ROLE USUARIO_DO_BANCO WITH LOGIN PASSWORD 'SENHA_GERADA';
CREATE DATABASE NOME_DO_BANCO OWNER USUARIO_DO_BANCO;
\q
```

Criar as tabelas **com o usuário da aplicação** (para que ele seja o dono):

```powershell
# No PC, na raiz do projeto
scp api/sql/001_inicial.sql SEU_USUARIO@IP_DO_SERVIDOR:/tmp/
```

```bash
psql -h localhost -U USUARIO_DO_BANCO -d NOME_DO_BANCO -v ON_ERROR_STOP=1 -f /tmp/001_inicial.sql
psql -h localhost -U USUARIO_DO_BANCO -d NOME_DO_BANCO -c '\dt'   # 8 tabelas, incluindo __EFMigrationsHistory
sudo ss -tlnp | grep 5432                                          # deve escutar só em 127.0.0.1 / ::1
```

`api/sql/001_inicial.sql` é idempotente: pode ser executado de novo sem efeito colateral.

### 2.3 Docker e código

```bash
sudo apt install -y docker.io docker-buildx git
sudo systemctl enable --now docker
cd ~ && git clone https://github.com/VictorOses/portal_gastos.git
cd portal_gastos
sudo docker build -f api/Dockerfile -t portal-gastos .
```

O build usa a **raiz** do repositório como contexto (copia `web/` e `api/`).

### 2.4 Segredos e container

```bash
openssl rand -hex 32                      # chave JWT de produção (nunca reutilizar a de appsettings.Development.json)
sudo nano /etc/portal-gastos.env
sudo chmod 600 /etc/portal-gastos.env
```

Conteúdo (sem aspas, sem espaços em volta do `=`):

```
ASPNETCORE_ENVIRONMENT=Production
ConnectionStrings__PortalGastos=Host=localhost;Port=5432;Database=NOME_DO_BANCO;Username=USUARIO_DO_BANCO;Password=SENHA_DO_BANCO
Jwt__Chave=CHAVE_JWT
```

Opcional, para ligar o "Pergunte ao app": `Gemini__Chave=CHAVE_DO_GEMINI` (criada em https://aistudio.google.com/apikey,
sem ativar cobrança). Sem essa linha, o recurso fica escondido.

```bash
sudo docker run -d \
  --name portal-gastos \
  --restart unless-stopped \
  --network host \
  --env-file /etc/portal-gastos.env \
  portal-gastos
```

Verificação (login inexistente deve dar **401**, o que prova API + banco funcionando):

```bash
sudo docker logs portal-gastos --tail 30
curl -s -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"ninguem@teste.com","senha":"x"}'; echo
```

> As variáveis do `--env-file` só são lidas na **criação** do container. Depois de alterar o arquivo,
> recrie o container (`docker rm -f` + `docker run`); `docker restart` não basta.

### 2.5 Nginx

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo nano /etc/nginx/sites-available/portal-gastos
```

```nginx
server {
    listen 80;
    server_name SEU_DOMINIO www.SEU_DOMINIO;

    # A API aceita importar backups de até 10 MB (BackupController); o padrão do Nginx é 1 MB
    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;   # IP real (rate limit do login é por IP)
        proxy_set_header X-Forwarded-Proto $scheme;                    # libera o cookie Secure
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/portal-gastos /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -s -H "Host: SEU_DOMINIO" http://localhost/api/info; echo
```

### 2.6 DNS

No painel do domínio (Registro.br, modo avançado → "Configurar zona DNS"):

| Tipo | Nome | Dados |
|---|---|---|
| A | *(vazio)* | `IP_DO_SERVIDOR` |
| A | `www` | `IP_DO_SERVIDOR` |

Não criar registro AAAA enquanto o Nginx não escutar em IPv6 (`listen [::]:80;`), senão a validação do
certificado pode falhar. Conferir a publicação:

```bash
dig +short NS SEU_DOMINIO
dig +short SEU_DOMINIO          # deve responder IP_DO_SERVIDOR
```

### 2.7 HTTPS (Certbot)

Somente depois de o DNS responder com o IP do servidor:

```bash
sudo certbot --nginx -d SEU_DOMINIO -d www.SEU_DOMINIO
sudo certbot renew --dry-run                     # testa a renovação automática
systemctl list-timers | grep certbot
```

O Certbot adiciona ao arquivo do site o bloco `listen 443 ssl` e o redirecionamento HTTP → HTTPS.

### 2.8 Primeiro usuário

`/api/auth/registrar` exige estar logado (não há cadastro público), então a primeira conta é criada
direto no banco, com a senha em hash BCrypt (custo 11, como `HasherDeSenhaBCrypt`) e as tags iniciais
(`Tag.Sugestoes`), reproduzindo o que o cadastro faria.

```bash
sudo apt install -y apache2-utils
read -s -p "Senha: " SENHA; echo                # rodar esta linha SOZINHA (não colar junto com as próximas)
```

```bash
HASH=$(htpasswd -bnBC 11 "" "$SENHA" | tr -d ':\n' | sed 's/^\$2y/$2b/')
unset SENHA
echo "${HASH:0:7} (${#HASH} caracteres)"         # esperado: $2b$11$ (60 caracteres)
```

```bash
if [[ "$HASH" == \$2b\$11\$* && ${#HASH} -eq 60 ]]; then
  sudo -u postgres psql -d NOME_DO_BANCO -v ON_ERROR_STOP=1 \
    -v nome="SEU_NOME" -v email="SEU_EMAIL" -v hash="$HASH" <<'SQL'
BEGIN;
INSERT INTO usuarios ("Id", "Nome", "Email", "SenhaHash", "CriadoEm")
VALUES (gen_random_uuid(), :'nome', lower(:'email'), :'hash', now());
INSERT INTO tags ("Id", "UsuarioId", "Nome", "Ativa", "CriadoEm")
SELECT gen_random_uuid(), u."Id", t.nome, true, now()
FROM usuarios u,
     unnest(ARRAY['Mercado','Alimentação','Transporte','Casa','Saúde','Lazer','Educação','Assinaturas']) AS t(nome)
WHERE u."Email" = lower(:'email');
COMMIT;
SQL
else
  echo "Hash inválido — nada foi gravado."
fi
```

Trocar a senha depois: repetir a geração do hash e usar
`UPDATE usuarios SET "SenhaHash" = :'hash' WHERE "Email" = lower(:'email');`.
Os demais usuários são criados pela tela do sistema, por quem já está logado.

---

## 3. Atualização (deploy)

Script instalado em `/usr/local/bin/deploy-portal-gastos` (`sudo chmod 755`). Fluxo:
GitHub → backup do banco → script SQL idempotente → imagem nova (tag = commit) → troca do container →
health check (login falso deve dar 401) → rollback automático para a imagem anterior se falhar.

```bash
#!/usr/bin/env bash
# Atualiza o Portal de Gastos: GitHub → backup → banco → imagem → container → verificação.
# Uso: sudo deploy-portal-gastos [--forcar]
set -euo pipefail

# Ajustar para o servidor
REPO=/home/SEU_USUARIO/portal_gastos
ENV_FILE=/etc/portal-gastos.env
NOME=portal-gastos
DB=NOME_DO_BANCO
DB_USER=USUARIO_DO_BANCO
BACKUP_DIR=/var/backups/portal-gastos

cd /
DONO=$(stat -c %U "$REPO")
git_() { sudo -u "$DONO" git -C "$REPO" "$@"; }

echo "==> 1/6 Buscando atualizações no GitHub"
ATUAL=$(git_ rev-parse HEAD)
git_ fetch --quiet origin main
NOVO=$(git_ rev-parse origin/main)

if [[ "$ATUAL" == "$NOVO" && "${1:-}" != "--forcar" ]]; then
  echo "Nada novo (versão $(git_ rev-parse --short HEAD)). Use --forcar para refazer mesmo assim."
  exit 0
fi

if [[ "$ATUAL" != "$NOVO" ]]; then
  echo "Mudanças que vão entrar:"
  git_ log --oneline "$ATUAL..$NOVO"
  MUDOU=$(git_ diff --name-only "$ATUAL" "$NOVO")
  if grep -q '^api/ApiPortalGastos.Infra.Data/Migrations/' <<<"$MUDOU" \
     && ! grep -q '^api/sql/001_inicial.sql$' <<<"$MUDOU"; then
    echo "ERRO: há migrations novas, mas api/sql/001_inicial.sql não foi atualizado. Nada foi alterado."
    exit 1
  fi
  git_ merge --ff-only --quiet "$NOVO"
fi
TAG=$(git_ rev-parse --short HEAD)

echo "==> 2/6 Backup do banco"
mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
ARQ="$BACKUP_DIR/pre-deploy-$(date +%Y%m%d-%H%M%S)-$TAG.sql.gz"
sudo -u postgres pg_dump "$DB" | gzip > "$ARQ"
echo "Backup salvo em $ARQ"
ls -1t "$BACKUP_DIR"/pre-deploy-*.sql.gz | tail -n +11 | xargs -r rm --

echo "==> 3/6 Aplicando o script do banco"
SENHA_DB=$(grep -oP 'Password=\K[^;]*' "$ENV_FILE")
PGPASSWORD="$SENHA_DB" psql -h localhost -U "$DB_USER" -d "$DB" \
  -v ON_ERROR_STOP=1 -q -f "$REPO/api/sql/001_inicial.sql" >/dev/null

echo "==> 4/6 Gerando a imagem $NOME:$TAG (pode levar alguns minutos)"
ANTERIOR=$(docker inspect --format '{{.Image}}' "$NOME" 2>/dev/null || true)
docker build -q -f "$REPO/api/Dockerfile" -t "$NOME:$TAG" -t "$NOME:latest" "$REPO" >/dev/null

subir() {
  docker rm -f "$NOME" >/dev/null 2>&1 || true
  docker run -d --name "$NOME" --restart unless-stopped --network host \
    --env-file "$ENV_FILE" "$1" >/dev/null
}
echo "==> 5/6 Trocando o container"
subir "$NOME:$TAG"

echo "==> 6/6 Verificando a nova versão"
for _ in $(seq 1 30); do
  CODIGO=$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:8080/api/auth/login \
    -H 'Content-Type: application/json' -d '{"email":"healthcheck@deploy","senha":"x"}' || true)
  if [[ "$CODIGO" == "401" ]]; then
    echo "OK: versão $TAG no ar."
    docker images "$NOME" --format '{{.Repository}}:{{.Tag}}' | grep -v ':latest$' \
      | tail -n +4 | xargs -r docker rmi >/dev/null 2>&1 || true
    exit 0
  fi
  sleep 1
done

echo "ERRO: a versão $TAG não respondeu em 30s. Últimas linhas do log:"
docker logs --tail 30 "$NOME" || true
if [[ -n "$ANTERIOR" ]]; then
  echo "Voltando para a versão anterior..."
  subir "$ANTERIOR"
fi
exit 1
```

Uso no dia a dia (no PC, depois do `git push` **e do CI verde** — seção 4):

```powershell
ssh -t SEU_USUARIO@IP_DO_SERVIDOR "sudo deploy-portal-gastos"
```

Limites conhecidos:
- Alguns segundos de indisponibilidade (502 no Nginx) durante a troca do container.
- O rollback volta só o código; mudanças no banco dependem do backup `pre-deploy-*`.
- Toda migration nova exige atualizar `api/sql/001_inicial.sql` (o script bloqueia o deploy se faltar).

---

## 4. CI (GitHub Actions)

Workflow em `.github/workflows/ci.yml`. Roda em todo push no `main`, em todo pull request e manualmente
(botão "Run workflow" na aba **Actions** do GitHub).

| Job | O que verifica |
|---|---|
| **API (.NET 8)** | `dotnet restore` → `build -c Release` → `test` (testes com banco em memória, sem PostgreSQL) |
| **Front (React + Vite)** | `pnpm install --frozen-lockfile` → `pnpm lint` (`tsc --noEmit`) → `pnpm build` |
| **Imagem Docker** | `docker build -f api/Dockerfile` — a mesma imagem do deploy; só roda se os dois anteriores passarem |

As versões do CI acompanham as do `api/Dockerfile` (Node 24, pnpm 9, .NET 8): ao mudar uma, mudar a outra.

Fluxo de entrega atual (o deploy ainda é disparado manualmente):

```
git push → CI no GitHub (api + web → docker) → verde? → sudo deploy-portal-gastos no servidor
```

---

## 5. Operação e manutenção

| Objetivo | Comando |
|---|---|
| Containers rodando | `sudo docker ps` |
| Log da aplicação | `sudo docker logs portal-gastos --tail 50` (`-f` acompanha em tempo real) |
| Serviços do sistema | `systemctl is-active postgresql nginx docker` |
| Log do Nginx | `sudo tail -f /var/log/nginx/access.log /var/log/nginx/error.log` |
| Testar configuração do Nginx | `sudo nginx -t` (sempre antes de `reload`) |
| Kernel em uso | `uname -r` (reiniciar quando o apt avisar "Pending kernel upgrade") |
| Portas escutando | `sudo ss -tlnp` |
| Imagens e backups | `sudo docker images portal-gastos` / `sudo ls -lh /var/backups/portal-gastos/` |

Após um reboot, tudo deve voltar sozinho: PostgreSQL, Nginx e Docker são serviços habilitados e o
container usa `--restart unless-stopped`.

---

## 6. Problemas já encontrados

| Sintoma | Causa | Solução |
|---|---|---|
| `password authentication failed` no `psql -h localhost` | Role sem senha ou senha diferente da usada | `ALTER ROLE ... WITH LOGIN PASSWORD '...'` |
| Login inexistente retorna **500** em vez de 401 | Senha do `.env` diferente da do banco | Testar a senha do arquivo: `PGPASSWORD="$(sudo grep -oP 'Password=\K[^;]*' /etc/portal-gastos.env)" psql -h localhost -U USUARIO_DO_BANCO -d NOME_DO_BANCO -c 'select 1;'`; alinhar com `ALTER ROLE` e recriar o container |
| Login de usuário existente retorna **500** | `SenhaHash` vazio (variável `HASH` vazia ao gravar) | Conferir `length("SenhaHash")` (deve ser 60) e regravar o hash com a trava do `if` |
| `htpasswd: command not found` | `apache2-utils` não instalado — e o shell segue para a próxima linha mesmo com erro | `sudo apt install -y apache2-utils`; em scripts, usar `set -euo pipefail` |
| Senha lida errada pelo `read -s` | Bloco colado de uma vez: a próxima linha vira a "senha" | Colar a linha do `read` sozinha |
| Possível `\r` no `.env` (texto vindo do Windows) | Quebra de linha CRLF | `sudo sed -i 's/\r$//' /etc/portal-gastos.env` |
| Avisos `DataProtection` no log da API | Chaves do Data Protection ficam dentro do container | Inofensivo: o login usa JWT assinado com `Jwt__Chave` |
| `Failed to determine the https port for redirect` | A API só fala HTTP; o HTTPS é do Nginx | Esperado |

---

## 7. Pendências

Concluído: servidor e firewall, PostgreSQL, container, Nginx, DNS, HTTPS, primeiro usuário,
script de deploy, CI e atualização para Node 24.

Em ordem de prioridade:

- [ ] **Backup automático diário** (`pg_dump` + `cron` + rotação), com **cópia fora do VPS** e teste de
      restauração. Os backups `pre-deploy-*` do script de deploy não substituem isso (ficam no mesmo disco).
- [ ] **Hardening**: login SSH só por chave, sem `root` e sem senha, `fail2ban`, conferir `unattended-upgrades`.
- [ ] **CD**: deploy automático quando o CI do `main` ficar verde, por SSH com um usuário `deploy`
      que só pode executar `sudo deploy-portal-gastos`.
- [ ] **Atualizar as Actions** do `ci.yml` (avisos "Node.js 20 is deprecated" do runtime das Actions):
      `actions/checkout@v7`, `actions/setup-node@v7`, `actions/setup-dotnet@v6`, `pnpm/action-setup@v6`.
- [ ] Opcionais: IPv6 (registro AAAA + `listen [::]`), decidir o destino do deploy no Render,
      versionar o script de deploy em `deploy/`, corrigir o `README.md` (ainda cita MySQL).
