using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

public class BuscaTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Meses() => new(_amb.NovoContexto());
    private BuscaService Busca() => new(_amb.NovoContexto());
    private TagService Tags() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Gasto(CategoriaLancamento categoria, string descricao, decimal valor, string data,
        Guid? tagId = null, bool recorrente = false, IReadOnlyList<ItemLancamentoRequest>? itens = null) =>
        new(categoria, descricao, valor, DateOnly.Parse(data), null, null, null, itens, recorrente, tagId);

    private Task Lancar(string competencia, NovoLancamentoRequest request, Guid? usuarioId = null) =>
        Meses().AdicionarLancamentoAsync(usuarioId ?? _amb.UsuarioId, competencia, request, _ct);

    [Fact]
    public async Task Encontra_sem_diferenciar_acento_nem_maiuscula_e_soma_por_mes()
    {
        await Lancar("2026-01", Gasto(CategoriaLancamento.Pix, "Consulta Médico clínico", 350, "2026-01-12"));
        await Lancar("2026-03", Gasto(CategoriaLancamento.Pix, "Retorno médico", 180, "2026-03-09"));
        await Lancar("2026-03", Gasto(CategoriaLancamento.Pix, "Padaria", 20, "2026-03-10"));

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "  MEDICO ", "2026-01", "2026-03", _ct);

        Assert.Equal("MEDICO", resultado.Termo);
        Assert.Equal(530, resultado.Total);
        Assert.Equal(2, resultado.Quantidade);
        Assert.Equal([350m, 0m, 180m], resultado.PorMes.Select(m => m.Total));
        Assert.Equal(["2026-01", "2026-02", "2026-03"], resultado.PorMes.Select(m => m.Competencia));
        // Mais recente primeiro
        Assert.Equal("Retorno médico", resultado.Lancamentos[0].Descricao);
        Assert.Equal("2026-03", resultado.Lancamentos[0].Competencia);
    }

    [Fact]
    public async Task Num_grupo_encontrado_por_item_conta_so_os_itens_que_bateram()
    {
        await Lancar("2026-02", Gasto(CategoriaLancamento.GastoExtra, "Compras do mês", 0, "2026-02-05", itens:
        [
            new ItemLancamentoRequest("Arroz", 20, DateOnly.Parse("2026-02-05")),
            new ItemLancamentoRequest("Remédio da farmácia", 30, DateOnly.Parse("2026-02-05")),
        ]));

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "remedio", "2026-02", "2026-02", _ct);

        var encontrado = Assert.Single(resultado.Lancamentos);
        Assert.Equal(30, encontrado.Valor);
        Assert.Equal(["Remédio da farmácia"], encontrado.Itens);

        // Pela descrição do grupo, conta o grupo inteiro
        var peloGrupo = await Busca().BuscarAsync(_amb.UsuarioId, "compras", "2026-02", "2026-02", _ct);
        Assert.Equal(50, peloGrupo.Total);
        Assert.Empty(peloGrupo.Lancamentos[0].Itens);
    }

    [Fact]
    public async Task Encontra_pelo_nome_da_tag()
    {
        var saude = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Saúde"), _ct);
        await Lancar("2026-04", Gasto(CategoriaLancamento.Pix, "Dentista", 250, "2026-04-02", saude.Id));
        await Lancar("2026-04", Gasto(CategoriaLancamento.Pix, "Cinema", 60, "2026-04-03"));

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "saude", "2026-04", "2026-04", _ct);

        var encontrado = Assert.Single(resultado.Lancamentos);
        Assert.Equal("Dentista", encontrado.Descricao);
        Assert.Equal(saude.Id, encontrado.TagId);
    }

    [Fact]
    public async Task Compartilhado_conta_so_a_parte_do_usuario()
    {
        // % compartilhado padrão: 60
        await Lancar("2026-05", Gasto(CategoriaLancamento.Compartilhado, "Mercado da casa", 100, "2026-05-04"));

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "mercado", "2026-05", "2026-05", _ct);

        Assert.Equal(60, resultado.Total);
        Assert.Equal(60, resultado.Lancamentos[0].Valor);
    }

    [Fact]
    public async Task Entradas_e_categorias_escondidas_ficam_de_fora()
    {
        await Lancar("2026-06", Gasto(CategoriaLancamento.Receita, "Reembolso uber", 40, "2026-06-01"));
        await Lancar("2026-06", Gasto(CategoriaLancamento.GastoExtra, "Uber", 25, "2026-06-02"));
        await Lancar("2026-06", Gasto(CategoriaLancamento.Pix, "Uber aeroporto", 80, "2026-06-03"));
        await Meses().OcultarCategoriaAsync(_amb.UsuarioId, "2026-06", CategoriaLancamento.Pix, _ct);

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "uber", "2026-06", "2026-06", _ct);

        var encontrado = Assert.Single(resultado.Lancamentos);
        Assert.Equal("Uber", encontrado.Descricao);
        Assert.Equal(25, resultado.Total);
    }

    [Fact]
    public async Task Meses_derivados_entram_com_os_recorrentes_copiados()
    {
        await Lancar("2026-01", Gasto(CategoriaLancamento.GastoFixo, "Academia", 100, "2026-01-10", recorrente: true));

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "academia", "2026-01", "2026-03", _ct);

        Assert.Equal(3, resultado.Quantidade);
        Assert.Equal(300, resultado.Total);
        Assert.Equal(["2026-03", "2026-02", "2026-01"], resultado.Lancamentos.Select(l => l.Competencia));
    }

    [Fact]
    public async Task Nao_encontra_dados_de_outro_usuario()
    {
        Guid outroId;
        using (var db = _amb.NovoContexto())
        {
            var outro = new Usuario("Outro", "outro@exemplo.com", "hash");
            db.Usuarios.Add(outro);
            db.SaveChanges();
            outroId = outro.Id;
        }
        await Lancar("2026-07", Gasto(CategoriaLancamento.Pix, "Uber", 30, "2026-07-01"), outroId);

        var resultado = await Busca().BuscarAsync(_amb.UsuarioId, "uber", "2026-07", "2026-07", _ct);

        Assert.Equal(0, resultado.Quantidade);
        Assert.Equal(0, resultado.Total);
    }

    [Theory]
    [InlineData("a", "2026-01", "2026-01")]
    [InlineData("", "2026-01", "2026-01")]
    [InlineData("uber", "2026-05", "2026-01")]
    [InlineData("uber", "2024-01", "2026-01")]
    public async Task Termo_curto_ou_periodo_invalido_e_recusado(string termo, string de, string ate)
    {
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Busca().BuscarAsync(_amb.UsuarioId, termo, de, ate, _ct));
    }
}
