using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Tests;

public class InsightsTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Meses() => new(_amb.NovoContexto());
    private InsightsService Insights() => new(_amb.NovoContexto());
    private CartaoService Cartoes() => new(_amb.NovoContexto());
    private TagService Tags() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Gasto(CategoriaLancamento categoria, string descricao, decimal valor, string data, Guid? tagId = null) =>
        new(categoria, descricao, valor, DateOnly.Parse(data), null, null, null, TagId: tagId);

    [Fact]
    public async Task Sem_meses_anteriores_nao_ha_tendencia_nem_variacao_por_categoria()
    {
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.GastoFixo, "Aluguel", 1000, "2026-10-05"), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.Equal(0, insights.MesesComparados);
        Assert.Null(insights.Tendencia);
        Assert.Empty(insights.CategoriasVariacao);
    }

    [Fact]
    public async Task Tendencia_compara_com_a_media_dos_meses_anteriores()
    {
        // PIX não é copiado entre meses (ao contrário de gasto fixo), então cada mês fica isolado:
        // 3 meses anteriores com 1000 cada; mês atual com 1500 (alta de 50%)
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-07", Gasto(CategoriaLancamento.Pix, "Contas", 1000, "2026-07-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-08", Gasto(CategoriaLancamento.Pix, "Contas", 1000, "2026-08-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-09", Gasto(CategoriaLancamento.Pix, "Contas", 1000, "2026-09-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.Pix, "Contas", 1500, "2026-10-05"), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.Equal(3, insights.MesesComparados);
        Assert.NotNull(insights.Tendencia);
        Assert.Equal(1500, insights.Tendencia!.GastosAtual);
        Assert.Equal(1000, insights.Tendencia.MediaAnterior);
        Assert.Equal(50, insights.Tendencia.PercentualVariacao);
        Assert.Equal("alta", insights.Tendencia.Direcao);
    }

    [Fact]
    public async Task Categoria_que_mais_mudou_e_a_de_maior_diferenca_em_valor()
    {
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-09", Gasto(CategoriaLancamento.GastoExtra, "Mercado", 1000, "2026-09-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-09", Gasto(CategoriaLancamento.Pix, "Academia", 100, "2026-09-05"), _ct);
        // Outubro: extras estável, mas PIX disparou (+400, maior diferença absoluta que qualquer outra categoria)
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.GastoExtra, "Mercado", 1000, "2026-10-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.Pix, "Academia", 500, "2026-10-05"), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        var destaque = insights.CategoriasVariacao.First();
        Assert.Equal(CategoriaLancamento.Pix, destaque.Categoria);
        Assert.Equal(500, destaque.ValorAtual);
        Assert.Equal(100, destaque.MediaAnterior);
        Assert.Equal(400, destaque.PercentualVariacao);
    }

    [Fact]
    public async Task Gasto_por_tag_soma_lancamentos_e_itens_com_tag_propria()
    {
        var mercado = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Mercado"), _ct);
        var lazer = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Lazer"), _ct);

        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            Gasto(CategoriaLancamento.GastoExtra, "Mercado do mês", 300, "2026-10-05", mercado.Id), _ct);
        // Grupo "Uber": um item sem tag própria (usa a do grupo) e outro com tag própria
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoExtra, "Uber", 0, new DateOnly(2026, 10, 2), null, null, null,
                [new("Corrida", 20, new DateOnly(2026, 10, 2), mercado.Id), new("Cinema", 50, new DateOnly(2026, 10, 2), lazer.Id)]), _ct);
        // Sem tag nenhuma
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.Pix, "Sem tag", 30, "2026-10-05"), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.Equal(320, insights.GastosPorTag.Single(g => g.TagNome == "Mercado").Valor); // 300 + 20
        Assert.Equal(50, insights.GastosPorTag.Single(g => g.TagNome == "Lazer").Valor);
        Assert.Equal(30, insights.GastosPorTag.Single(g => g.TagNome == "Sem tag").Valor);
        Assert.Equal(100, Math.Round(insights.GastosPorTag.Sum(g => g.Percentual)));
    }

    [Fact]
    public async Task Compartilhado_entra_no_ranking_de_tag_so_com_a_parte_do_usuario()
    {
        var mercado = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Mercado"), _ct);
        await Meses().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(null, null, 60), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 1000, "2026-10-05", mercado.Id), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.Equal(600, insights.GastosPorTag.Single().Valor); // 60% de 1000
    }

    [Fact]
    public async Task Maiores_gastos_vem_em_ordem_decrescente()
    {
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.GastoFixo, "Aluguel", 1500, "2026-10-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.Pix, "Academia", 100, "2026-10-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.GastoExtra, "Mercado", 600, "2026-10-05"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", new NovoLancamentoRequest(CategoriaLancamento.Receita, "Freela", 2000, new DateOnly(2026, 10, 5), null, null, null), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.Equal(["Aluguel", "Mercado", "Academia"], insights.MaioresGastos.Select(g => g.Descricao));
        Assert.DoesNotContain(insights.MaioresGastos, g => g.Descricao == "Freela"); // entrada não é gasto
    }

    [Fact]
    public async Task Projecao_so_existe_para_o_mes_corrente_de_verdade()
    {
        var cartao = await Cartoes().CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 5000, 5), _ct);
        var mesPassado = await Insights().ObterAsync(_amb.UsuarioId, "2020-01", _ct);
        Assert.Null(mesPassado.Projecao);

        var hoje = DateOnly.FromDateTime(DateTime.Today);
        var competenciaAtual = Competencia.De(hoje);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, competenciaAtual,
            new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, "Compra", 100, hoje, cartao.Id, null, null), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, competenciaAtual, _ct);

        Assert.NotNull(insights.Projecao);
        Assert.Equal(hoje.Day, insights.Projecao!.DiasPassados);
        Assert.True(insights.Projecao.GastosAteAgora >= 100);
    }

    [Fact]
    public async Task Evolucao_por_categoria_traz_os_6_meses_ate_a_competencia_pedida()
    {
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Gasto(CategoriaLancamento.GastoFixo, "Aluguel", 1000, "2026-10-05"), _ct);

        var insights = await Insights().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.Equal(6, insights.EvolucaoPorCategoria.Count);
        Assert.Equal("2026-10", insights.EvolucaoPorCategoria.Last().Competencia);
        Assert.Equal("2026-05", insights.EvolucaoPorCategoria.First().Competencia);
        Assert.Equal(1000, insights.EvolucaoPorCategoria.Last().Fixos);
    }
}
