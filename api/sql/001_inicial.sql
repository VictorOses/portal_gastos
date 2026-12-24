CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE usuarios (
        "Id" uuid NOT NULL,
        "Nome" character varying(100) NOT NULL,
        "Email" character varying(160) NOT NULL,
        "SenhaHash" character varying(100) NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_usuarios" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE cartoes (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Nome" character varying(60) NOT NULL,
        "Limite" numeric(12,2) NOT NULL,
        "DiaFechamento" integer NOT NULL,
        "Ativo" boolean NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_cartoes" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_cartoes_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE categorias_ocultas (
        "UsuarioId" uuid NOT NULL,
        "Categoria" integer NOT NULL,
        "APartirDe" char(7) NOT NULL,
        CONSTRAINT "PK_categorias_ocultas" PRIMARY KEY ("UsuarioId", "Categoria"),
        CONSTRAINT "FK_categorias_ocultas_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE meses (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Competencia" char(7) NOT NULL,
        "Salario" numeric(12,2) NOT NULL,
        "ReservaDesejada" numeric(12,2) NOT NULL,
        "PercentualCompartilhado" numeric(5,2) NOT NULL,
        "SaldoAnteriorInformado" numeric(12,2),
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_meses" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_meses_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE tags (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Nome" character varying(30) NOT NULL,
        "Ativa" boolean NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_tags" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_tags_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE lancamentos (
        "Id" uuid NOT NULL,
        "MesId" uuid NOT NULL,
        "Categoria" integer NOT NULL,
        "Descricao" character varying(120) NOT NULL,
        "Valor" numeric(12,2) NOT NULL,
        "Data" date NOT NULL,
        "CartaoId" uuid,
        "ParcelaAtual" integer,
        "TotalParcelas" integer,
        "Recorrente" boolean NOT NULL,
        "TagId" uuid,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_lancamentos" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_lancamentos_cartoes_CartaoId" FOREIGN KEY ("CartaoId") REFERENCES cartoes ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_lancamentos_meses_MesId" FOREIGN KEY ("MesId") REFERENCES meses ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_lancamentos_tags_TagId" FOREIGN KEY ("TagId") REFERENCES tags ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE TABLE itens_lancamento (
        "Id" uuid NOT NULL,
        "LancamentoId" uuid NOT NULL,
        "Descricao" character varying(120) NOT NULL,
        "Valor" numeric(12,2) NOT NULL,
        "Data" date NOT NULL,
        "TagId" uuid,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_itens_lancamento" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_itens_lancamento_lancamentos_LancamentoId" FOREIGN KEY ("LancamentoId") REFERENCES lancamentos ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_itens_lancamento_tags_TagId" FOREIGN KEY ("TagId") REFERENCES tags ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_cartoes_UsuarioId_Ativo" ON cartoes ("UsuarioId", "Ativo");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_itens_lancamento_LancamentoId" ON itens_lancamento ("LancamentoId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_itens_lancamento_TagId" ON itens_lancamento ("TagId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_lancamentos_CartaoId" ON lancamentos ("CartaoId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_lancamentos_MesId" ON lancamentos ("MesId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_lancamentos_TagId" ON lancamentos ("TagId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE UNIQUE INDEX "IX_meses_UsuarioId_Competencia" ON meses ("UsuarioId", "Competencia");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE INDEX "IX_tags_UsuarioId_Ativa" ON tags ("UsuarioId", "Ativa");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    CREATE UNIQUE INDEX "IX_usuarios_Email" ON usuarios ("Email");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261030223228_Inicial') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261030223228_Inicial', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261101151505_NotaDoMes') THEN
    ALTER TABLE meses ADD "Nota" character varying(1000);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261101151505_NotaDoMes') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261101151505_NotaDoMes', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261204165558_ApelidosDeLoja') THEN
    CREATE TABLE apelidos_de_loja (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Chave" character varying(120) NOT NULL,
        "Descricao" character varying(120) NOT NULL,
        "NomeNoApp" character varying(120),
        "Categoria" integer,
        "TagId" uuid,
        "Ignorar" boolean NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_apelidos_de_loja" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_apelidos_de_loja_tags_TagId" FOREIGN KEY ("TagId") REFERENCES tags ("Id") ON DELETE SET NULL,
        CONSTRAINT "FK_apelidos_de_loja_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261204165558_ApelidosDeLoja') THEN
    CREATE INDEX "IX_apelidos_de_loja_TagId" ON apelidos_de_loja ("TagId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261204165558_ApelidosDeLoja') THEN
    CREATE UNIQUE INDEX "IX_apelidos_de_loja_UsuarioId_Chave" ON apelidos_de_loja ("UsuarioId", "Chave");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261204165558_ApelidosDeLoja') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261204165558_ApelidosDeLoja', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    CREATE TABLE chaves_de_captura (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "HashDaChave" character varying(64) NOT NULL,
        "Prefixo" character varying(8) NOT NULL,
        "RevogadaEm" timestamp with time zone,
        "UltimoUsoEm" timestamp with time zone,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_chaves_de_captura" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_chaves_de_captura_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    CREATE TABLE compras_detectadas (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Loja" character varying(120) NOT NULL,
        "Valor" numeric(12,2) NOT NULL,
        "Data" date NOT NULL,
        "Hora" time without time zone NOT NULL,
        "FinalDoCartao" character varying(4) NOT NULL,
        "Status" integer NOT NULL,
        "ChaveDeDuplicidade" character varying(200) NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_compras_detectadas" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_compras_detectadas_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    CREATE UNIQUE INDEX "IX_chaves_de_captura_HashDaChave" ON chaves_de_captura ("HashDaChave");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    CREATE INDEX "IX_chaves_de_captura_UsuarioId" ON chaves_de_captura ("UsuarioId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    CREATE UNIQUE INDEX "IX_compras_detectadas_UsuarioId_ChaveDeDuplicidade" ON compras_detectadas ("UsuarioId", "ChaveDeDuplicidade");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    CREATE INDEX "IX_compras_detectadas_UsuarioId_Status" ON compras_detectadas ("UsuarioId", "Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215171221_ComprasDetectadas') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261215171221_ComprasDetectadas', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215194543_UsuarioAdministrador') THEN
    ALTER TABLE usuarios ADD "Administrador" boolean NOT NULL DEFAULT FALSE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261215194543_UsuarioAdministrador') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261215194543_UsuarioAdministrador', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261219221634_AdicionaInscricaoPush') THEN
    CREATE TABLE inscricoes_push (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Endpoint" character varying(500) NOT NULL,
        "ChaveP256dh" character varying(255) NOT NULL,
        "ChaveAuth" character varying(255) NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_inscricoes_push" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_inscricoes_push_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261219221634_AdicionaInscricaoPush') THEN
    CREATE UNIQUE INDEX "IX_inscricoes_push_Endpoint" ON inscricoes_push ("Endpoint");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261219221634_AdicionaInscricaoPush') THEN
    CREATE INDEX "IX_inscricoes_push_UsuarioId" ON inscricoes_push ("UsuarioId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261219221634_AdicionaInscricaoPush') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261219221634_AdicionaInscricaoPush', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261222124734_CartaoPorItem') THEN
    ALTER TABLE itens_lancamento ADD "CartaoId" uuid;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261222124734_CartaoPorItem') THEN
    CREATE INDEX "IX_itens_lancamento_CartaoId" ON itens_lancamento ("CartaoId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261222124734_CartaoPorItem') THEN
    ALTER TABLE itens_lancamento ADD CONSTRAINT "FK_itens_lancamento_cartoes_CartaoId" FOREIGN KEY ("CartaoId") REFERENCES cartoes ("Id") ON DELETE RESTRICT;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261222124734_CartaoPorItem') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261222124734_CartaoPorItem', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223182028_LocalNasCompras') THEN
    ALTER TABLE lancamentos ADD "Local" character varying(200);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223182028_LocalNasCompras') THEN
    ALTER TABLE compras_detectadas ADD "Local" character varying(200);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223182028_LocalNasCompras') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261223182028_LocalNasCompras', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223192821_ChavesDeAcesso') THEN
    CREATE TABLE chaves_de_acesso (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "Credencial" character varying(1364) NOT NULL,
        "ChavePublica" bytea NOT NULL,
        "Contador" bigint NOT NULL,
        "Aparelho" character varying(60) NOT NULL,
        "UltimoUsoEm" timestamp with time zone,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_chaves_de_acesso" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_chaves_de_acesso_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223192821_ChavesDeAcesso') THEN
    CREATE UNIQUE INDEX "IX_chaves_de_acesso_Credencial" ON chaves_de_acesso ("Credencial");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223192821_ChavesDeAcesso') THEN
    CREATE INDEX "IX_chaves_de_acesso_UsuarioId" ON chaves_de_acesso ("UsuarioId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223192821_ChavesDeAcesso') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261223192821_ChavesDeAcesso', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223204422_Compartilhamentos') THEN
    CREATE TABLE compartilhamentos (
        "Id" uuid NOT NULL,
        "DonoId" uuid NOT NULL,
        "ConvidadoId" uuid,
        "Codigo" character varying(8),
        "CodigoExpiraEm" timestamp with time zone,
        "Inicio" char(7),
        "Fim" char(7),
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_compartilhamentos" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_compartilhamentos_usuarios_ConvidadoId" FOREIGN KEY ("ConvidadoId") REFERENCES usuarios ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_compartilhamentos_usuarios_DonoId" FOREIGN KEY ("DonoId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223204422_Compartilhamentos') THEN
    CREATE UNIQUE INDEX "IX_compartilhamentos_Codigo" ON compartilhamentos ("Codigo");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223204422_Compartilhamentos') THEN
    CREATE UNIQUE INDEX "IX_compartilhamentos_ConvidadoId_aberto" ON compartilhamentos ("ConvidadoId") WHERE "Fim" IS NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223204422_Compartilhamentos') THEN
    CREATE UNIQUE INDEX "IX_compartilhamentos_DonoId_aberto" ON compartilhamentos ("DonoId") WHERE "Fim" IS NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261223204422_Compartilhamentos') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261223204422_Compartilhamentos', '8.0.32');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261224203238_IdentificacoesDeCartao') THEN
    ALTER TABLE compras_detectadas ADD "NomeDoCartao" character varying(60);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261224203238_IdentificacoesDeCartao') THEN
    CREATE TABLE identificacoes_de_cartao (
        "Id" uuid NOT NULL,
        "UsuarioId" uuid NOT NULL,
        "CartaoId" uuid NOT NULL,
        "Texto" character varying(60) NOT NULL,
        "Chave" character varying(60) NOT NULL,
        "CriadoEm" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_identificacoes_de_cartao" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_identificacoes_de_cartao_cartoes_CartaoId" FOREIGN KEY ("CartaoId") REFERENCES cartoes ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_identificacoes_de_cartao_usuarios_UsuarioId" FOREIGN KEY ("UsuarioId") REFERENCES usuarios ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261224203238_IdentificacoesDeCartao') THEN
    CREATE INDEX "IX_identificacoes_de_cartao_CartaoId" ON identificacoes_de_cartao ("CartaoId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261224203238_IdentificacoesDeCartao') THEN
    CREATE UNIQUE INDEX "IX_identificacoes_de_cartao_UsuarioId_Chave" ON identificacoes_de_cartao ("UsuarioId", "Chave");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261224203238_IdentificacoesDeCartao') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261224203238_IdentificacoesDeCartao', '8.0.32');
    END IF;
END $EF$;
COMMIT;

