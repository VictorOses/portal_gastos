using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

public class GruposTests
{
    private readonly Ambiente _amb = new();
    private MesService Servico() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Uber(params (string Descricao, decimal Valor, string Data)[] itens) =>
        new(CategoriaLancamento.GastoExtra, "Uber", 0, new DateOnly(2026, 10, 1), null, null, null,
            itens.Select(i => new ItemLancamentoRequest(i.Descricao, i.Valor, DateOnly.Parse(i.Data))).ToList());

    [Fact]
    public async Task Valor_do_grupo_e_a_soma_dos_itens()
    {
        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            Uber(("Ida", 18.90m, "2026-10-02"), ("Volta", 21.40m, "2026-10-02"), ("Aeroporto", 54.75m, "2026-10-16")), default);

        var uber = Assert.Single(mes.Lancamentos);
        Assert.Equal(95.05m, uber.Valor);
        Assert.Equal(3, uber.Itens.Count);
        Assert.Equal(95.05m, mes.Totais.Extras);
    }

    [Fact]
    public async Task Editar_grupo_substitui_os_itens()
    {
        var criado = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Uber(("Ida", 10, "2026-10-02")), default);
        var id = criado.Lancamentos.Single().Id;

        var editado = await Servico().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", id,
            new AtualizarLancamentoRequest("Uber", 0, new DateOnly(2026, 10, 1), null, null, null,
                [new("Ida", 10, new DateOnly(2026, 10, 2)), new("Volta", 12.5m, new DateOnly(2026, 10, 3))]), default);

        var uber = editado.Lancamentos.Single();
        Assert.Equal(22.5m, uber.Valor);
        Assert.Equal(["Ida", "Volta"], uber.Itens.Select(i => i.Descricao));

        // Voltar a ser um lançamento simples
        var simples = await Servico().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", id,
            new AtualizarLancamentoRequest("Uber", 30, new DateOnly(2026, 10, 1), null, null, null), default);
        Assert.Empty(simples.Lancamentos.Single().Itens);
        Assert.Equal(30, simples.Lancamentos.Single().Valor);
    }

    [Fact]
    public async Task Itens_invalidos_e_grupo_parcelado_sao_rejeitados()
    {
        var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AdicionarLancamentoAsync(
            _amb.UsuarioId, "2026-10", Uber(("Ida", 0, "2026-10-02")), default));
        Assert.Contains("maior que zero", ex.Message);

        ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AdicionarLancamentoAsync(
            _amb.UsuarioId, "2026-10", Uber(("Ida", 10, "2026-11-02")), default));
        Assert.Contains("dentro do mês", ex.Message);

        var cartao = await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), default);
        var parcelado = new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, "Compras", 0, new DateOnly(2026, 10, 1), cartao.Id, 1, 3,
            [new("TV", 100, new DateOnly(2026, 10, 1))]);
        ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", parcelado, default));
        Assert.Contains("não podem ser parcelados", ex.Message);
    }

    [Fact]
    public async Task Grupo_fixo_e_copiado_com_os_itens_para_o_mes_seguinte()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Assinaturas", 0, new DateOnly(2026, 10, 1), null, null, null,
                [new("Streaming", 39.90m, new DateOnly(2026, 10, 5)), new("Música", 21.90m, new DateOnly(2026, 10, 31))], Recorrente: true), default);

        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", default);
        var assinaturas = Assert.Single(novembro.Lancamentos);
        Assert.Equal(61.80m, assinaturas.Valor);
        Assert.Equal(new DateOnly(2026, 11, 30), assinaturas.Itens.Single(i => i.Descricao == "Música").Data);

        // Editar o grupo derivado materializa o mês mantendo o mesmo ID
        var editado = await Servico().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-11", assinaturas.Id,
            new AtualizarLancamentoRequest("Assinaturas", 0, new DateOnly(2026, 11, 1), null, null, null,
                [new("Streaming", 44.90m, new DateOnly(2026, 11, 5))]), default);
        Assert.True(editado.Salvo);
        Assert.Equal(44.90m, editado.Lancamentos.Single(l => l.Id == assinaturas.Id).Valor);
    }
}

public class CompartilhadosTests
{
    private readonly Ambiente _amb = new();
    private MesService Servico() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Compartilhado(string descricao, decimal valor, Guid? cartaoId = null) =>
        new(CategoriaLancamento.Compartilhado, descricao, valor, new DateOnly(2026, 10, 10), cartaoId, null, null);

    [Fact]
    public async Task No_saldo_entra_so_a_minha_parte()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(5000, null), default);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Compartilhado("Mercado", 900), default);
        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Compartilhado("Condomínio", 650), default);

        Assert.Equal(60, mes.PercentualCompartilhado);
        Assert.Equal(1550, mes.Totais.Compartilhados);
        Assert.Equal(930, mes.Totais.MinhaParteCompartilhados);
        Assert.Equal(930, mes.Totais.Gastos);
        Assert.Equal(5000 - 930, mes.Totais.Saldo);
    }

    [Fact]
    public async Task Percentual_editavel_e_herdado_pelos_meses_seguintes()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Compartilhado("Mercado", 1000), default);
        var outubro = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(null, null, 50), default);
        Assert.Equal(500, outubro.Totais.Gastos);

        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", default);
        Assert.Equal(50, novembro.PercentualCompartilhado);

        await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(null, null, 101), default));
    }

    [Fact]
    public async Task No_cartao_conta_o_valor_cheio()
    {
        var cartao = await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), default);

        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Compartilhado("Jantar", 240, cartao.Id), default);

        Assert.Equal(240, mes.UsoCartoes[cartao.Id]);
        Assert.Equal(144, mes.Totais.Gastos);
        Assert.Equal(0, mes.Totais.Cartao); // não aparece duplicado na seção do cartão
    }

    [Fact]
    public async Task So_os_compartilhados_marcados_vao_para_o_mes_seguinte()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            Compartilhado("Condomínio", 650) with { Recorrente = true }, default);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.Compartilhado, "Mercado", 0, new DateOnly(2026, 10, 31), null, null, null,
                [new("Feira", 120, new DateOnly(2026, 10, 3)), new("Atacadão", 480, new DateOnly(2026, 10, 31))], Recorrente: true), default);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Compartilhado("Jantar", 240), default);

        // Novembro e dezembro (não salvos) trazem só os recorrentes, inclusive o grupo com os itens
        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", default);
        Assert.Equal(["Condomínio", "Mercado"], novembro.Lancamentos.Select(l => l.Descricao).Order());
        Assert.All(novembro.Lancamentos, l => Assert.True(l.Recorrente));
        var mercado = novembro.Lancamentos.Single(l => l.Descricao == "Mercado");
        Assert.Equal(600, mercado.Valor);
        Assert.Equal(new DateOnly(2026, 11, 30), mercado.Itens.Single(i => i.Descricao == "Atacadão").Data);
        Assert.Equal(650 + 600, novembro.Totais.Compartilhados);
        Assert.Equal(2, (await Servico().ObterAsync(_amb.UsuarioId, "2026-12", default)).Lancamentos.Count);

        // Desmarcar em novembro faz parar de repetir a partir de dezembro
        var condominio = novembro.Lancamentos.Single(l => l.Descricao == "Condomínio");
        await Servico().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-11", condominio.Id,
            new AtualizarLancamentoRequest("Condomínio", 650, condominio.Data, null, null, null, Recorrente: false), default);
        var dezembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-12", default);
        Assert.Equal(["Mercado"], dezembro.Lancamentos.Select(l => l.Descricao));
    }

    [Fact]
    public async Task So_fixos_ou_compartilhados_podem_ser_recorrentes()
    {
        var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.Pix, "Academia", 99, new DateOnly(2026, 10, 3), null, null, null, Recorrente: true), default));
        Assert.Contains("Só gastos fixos ou compartilhados", ex.Message);
    }

    [Fact]
    public async Task Compartilhado_pode_ser_parcelado_mas_exige_cartao()
    {
        var cartao = await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), default);

        var semCartao = await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.Compartilhado, "TV", 300, new DateOnly(2026, 10, 10), null, 1, 3), default));
        Assert.Contains("Escolha um cartão", semCartao.Message);

        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.Compartilhado, "TV", 300, new DateOnly(2026, 10, 10), cartao.Id, 1, 3), default);
        var tv = Assert.Single(mes.Lancamentos);
        Assert.Equal(1, tv.ParcelaAtual);
        Assert.Equal(3, tv.TotalParcelas);

        // Parcela em aberto continua no mês seguinte, igual ao cartão de crédito
        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", default);
        var tvNovembro = Assert.Single(novembro.Lancamentos);
        Assert.Equal(2, tvNovembro.ParcelaAtual);
    }

    [Fact]
    public void Saldo_para_o_mes_seguinte_usa_so_a_minha_parte()
    {
        var usuario = Guid.NewGuid();
        var outubro = new MesFinanceiro(usuario, "2026-10", 1000, 400, 60);
        outubro.AdicionarLancamento(CategoriaLancamento.Compartilhado, new DadosLancamento("Aluguel", 1500, new DateOnly(2026, 10, 5)));

        var novembro = new ResolvedorDeMeses([outubro]).Resolver("2026-11");

        Assert.Equal(100, novembro.SaldoAnterior); // 1000 - 900 (60% de 1500)
    }
}
