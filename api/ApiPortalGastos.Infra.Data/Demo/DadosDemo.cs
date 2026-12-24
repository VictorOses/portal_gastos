using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Infra.Data.Contexto;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Infra.Data.Demo;

/// <summary>
/// Modo demonstração: banco em memória (sem MySQL) com um usuário e dados de exemplo.
/// Tudo some quando a API é desligada. Só para validar o front em desenvolvimento.
/// </summary>
public static class DadosDemo
{
    public const string ChaveConfiguracao = "ModoDemo";
    public const string Email = "demo@portal.com";
    public const string Senha = "demo123";

    private const string NomeDoBanco = "portal-gastos-demo";

    public static void ConfigurarBanco(DbContextOptionsBuilder options) => options.UseInMemoryDatabase(NomeDoBanco);

    public static async Task PopularAsync(AppDbContext db, IHasherDeSenha hasher)
    {
        if (await db.Usuarios.AnyAsync()) return;

        var usuario = new Usuario("Usuário Demo", Email, hasher.Gerar(Senha));
        var nubank = new Cartao(usuario.Id, "Nubank", 5000, 5);
        var inter = new Cartao(usuario.Id, "Inter", 3000, 15);
        var tags = Tag.Sugestoes.ToDictionary(nome => nome, nome => new Tag(usuario.Id, nome));
        Guid T(string nome) => tags[nome].Id;

        // Dois meses salvos antes do atual: o mês atual recebe deles o que continua (parcelas e recorrentes)
        var hoje = DateOnly.FromDateTime(DateTime.Today);
        var atual = Competencia.De(hoje);
        var anterior = Competencia.Deslocar(atual, -1);
        var retrasado = Competencia.Deslocar(atual, -2);

        var mesRetrasado = new MesFinanceiro(usuario.Id, retrasado, 5000, 400);
        Lancar(mesRetrasado, CategoriaLancamento.GastoFixo, "Aluguel", 1500, 5, tag: T("Casa"));
        Lancar(mesRetrasado, CategoriaLancamento.GastoFixo, "Internet", 120, 10);
        Lancar(mesRetrasado, CategoriaLancamento.CartaoCredito, "Notebook", 450, 18, nubank.Id, parcela: (1, 4));
        Lancar(mesRetrasado, CategoriaLancamento.Pix, "Academia", 99.90m, 3, tag: T("Saúde"));
        Lancar(mesRetrasado, CategoriaLancamento.GastoExtra, "Mercado", 620.35m, 12, tag: T("Mercado"));
        Lancar(mesRetrasado, CategoriaLancamento.GastoExtra, "Restaurante", 85, 22, inter.Id, tag: T("Alimentação"));

        var mesAnterior = new MesFinanceiro(usuario.Id, anterior, 5000, 500);
        Lancar(mesAnterior, CategoriaLancamento.GastoFixo, "Aluguel", 1500, 5, tag: T("Casa"));
        Lancar(mesAnterior, CategoriaLancamento.GastoFixo, "Internet", 120, 10);
        Lancar(mesAnterior, CategoriaLancamento.CartaoCredito, "Notebook", 450, 18, nubank.Id, parcela: (2, 4));
        Lancar(mesAnterior, CategoriaLancamento.CartaoCredito, "Tênis", 300, 9, inter.Id, parcela: (1, 2));
        Lancar(mesAnterior, CategoriaLancamento.Pix, "Academia", 99.90m, 3, tag: T("Saúde"));
        Lancar(mesAnterior, CategoriaLancamento.GastoExtra, "Mercado", 710.80m, 14, tag: T("Mercado"));
        Lancar(mesAnterior, CategoriaLancamento.GastoExtra, "Farmácia", 64.50m, 20, tag: T("Saúde"));
        Lancar(mesAnterior, CategoriaLancamento.Receita, "Freela", 800, 25);
        // Lançamento agrupado: várias corridas somadas numa linha só
        // O item "Show" tem tag própria (Lazer); os demais seguem a do grupo (Transporte)
        Lancar(mesAnterior, CategoriaLancamento.GastoExtra, "Uber", 0, 2, tag: T("Transporte"), itens:
        [
            ("Casa → trabalho", 18.90m, 2, null),
            ("Trabalho → casa", 21.40m, 2, null),
            ("Aeroporto", 54.75m, 16, null),
            ("Show", 32.10m, 23, T("Lazer")),
        ]);
        // Compartilhados: no saldo entram só os 60% do usuário. Os recorrentes vão para o mês seguinte.
        Lancar(mesAnterior, CategoriaLancamento.Compartilhado, "Mercado do mês", 900, 6, recorrente: true, tag: T("Mercado"));
        Lancar(mesAnterior, CategoriaLancamento.Compartilhado, "Condomínio", 650, 10, recorrente: true);
        Lancar(mesAnterior, CategoriaLancamento.Compartilhado, "Jantar fora", 240, 21, nubank.Id, tag: T("Alimentação"));
        // Grupo que se repete: somar uma compra detectada nele pede confirmação
        Lancar(mesAnterior, CategoriaLancamento.Compartilhado, "Casa", 0, 5, nubank.Id, recorrente: true, tag: T("Casa"), itens:
        [
            ("Diarista", 180, 5, null),
            ("Produtos de limpeza", 64.80m, 10, null),
        ]);

        db.Usuarios.Add(usuario);
        db.Cartoes.AddRange(nubank, inter);
        db.Tags.AddRange(tags.Values);
        db.Meses.AddRange(mesRetrasado, mesAnterior);
        await db.SaveChangesAsync();

        await LancarGruposDoMesAsync(db, usuario.Id, hoje, nubank.Id, T("Transporte"), T("Alimentação"));
        await AvisarComprasAsync(db, usuario.Id, hoje, T("Alimentação"));
    }

    /// <summary>Grupos do mês atual, que podem receber as compras detectadas. Pelo serviço, para o mês ser gravado como no uso normal.</summary>
    private static async Task LancarGruposDoMesAsync(AppDbContext db, Guid usuarioId, DateOnly hoje, Guid cartaoId, Guid transporte, Guid alimentacao)
    {
        // Nenhum item depois de hoje
        DateOnly Dia(int dia) => new(hoje.Year, hoje.Month, Math.Min(dia, hoje.Day));
        var meses = new MesService(db);
        await meses.AdicionarLancamentoAsync(usuarioId, Competencia.De(hoje), new NovoLancamentoRequest(
            CategoriaLancamento.CartaoCredito, "Uber", 0, Dia(17), cartaoId, null, null,
            [new("Trabalho", 18.70m, Dia(4)), new("Aeroporto", 52.30m, Dia(11)), new("Consulta", 21.40m, Dia(17))], TagId: transporte), default);
        await meses.AdicionarLancamentoAsync(usuarioId, Competencia.De(hoje), new NovoLancamentoRequest(
            CategoriaLancamento.CartaoCredito, "iFood", 0, Dia(13), cartaoId, null, null,
            [new("Almoço", 39.90m, Dia(6)), new("Hambúrguer", 57.50m, Dia(13))], TagId: alimentacao), default);
    }

    /// <summary>Avisos como os do atalho do iPhone. A pizzaria já está vinculada ao grupo iFood; as outras lojas são novas.</summary>
    private static async Task AvisarComprasAsync(AppDbContext db, Guid usuarioId, DateOnly hoje, Guid alimentacao)
    {
        // No dia 1º, "ontem" cairia no mês anterior, que não tem esses grupos
        var ontem = hoje.Day == 1 ? hoje : hoje.AddDays(-1);
        var vinculo = new ApelidoDeLoja(usuarioId, "PIZZARIA BELLA");
        vinculo.Vincular("iFood", CategoriaLancamento.CartaoCredito, alimentacao);

        db.ApelidosDeLoja.Add(vinculo);
        db.ComprasDetectadas.AddRange(
            new CompraDetectada(usuarioId, "UBER TRIP", 23.90m, hoje, new TimeOnly(9, 42), "4821", "Av. Paulista, 1000\nBela Vista"),
            new CompraDetectada(usuarioId, "LEROY MERLIN", 142, hoje, new TimeOnly(8, 15), "4821"),
            new CompraDetectada(usuarioId, "UBER TRIP", 31.50m, ontem, new TimeOnly(22, 8), "4821"),
            new CompraDetectada(usuarioId, "PIZZARIA BELLA", 68.90m, ontem, new TimeOnly(20, 31), "4821"),
            new CompraDetectada(usuarioId, "PADARIA CENTRAL", 18.40m, ontem, new TimeOnly(8, 12), "4821"),
            // Banco que manda o nome do cartão em vez do final
            new CompraDetectada(usuarioId, "FARMACIA SAO JOAO", 27.35m, ontem, new TimeOnly(18, 5), "", nomeDoCartao: "Exemplo Gold"));
        await db.SaveChangesAsync();
    }

    private static void Lancar(
        MesFinanceiro mes, CategoriaLancamento categoria, string descricao, decimal valor, int dia,
        Guid? cartaoId = null, (int Atual, int Total)? parcela = null, (string Descricao, decimal Valor, int Dia, Guid? Tag)[]? itens = null,
        bool recorrente = false, Guid? tag = null)
    {
        DateOnly NoMes(int d) => Competencia.MesmoDiaEm(new DateOnly(2000, 1, d), mes.Competencia);
        var dadosItens = itens?.Select(i => new DadosItem(i.Descricao, i.Valor, NoMes(i.Dia), TagId: i.Tag)).ToList();
        mes.AdicionarLancamento(categoria,
            new DadosLancamento(descricao, valor, NoMes(dia), cartaoId, parcela?.Atual, parcela?.Total, dadosItens, recorrente, tag));
    }
}
