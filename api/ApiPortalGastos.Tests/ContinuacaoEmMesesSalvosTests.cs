using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Tests;

/// <summary>
/// Parcelas e gastos que se repetem também chegam aos meses seguintes que já estavam salvos.
/// Corrigir ou apagar o original acompanha a cópia, a não ser que ela tenha sido editada à mão.
/// </summary>
public class ContinuacaoEmMesesSalvosTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    private Task<MesDto> Mes(string competencia) => Servico().ObterAsync(_amb.UsuarioId, competencia, _ct);

    private Task SalvarMes(string competencia) =>
        Servico().AtualizarAsync(_amb.UsuarioId, competencia, new AtualizarMesRequest(5000, 400), _ct);

    private async Task<Guid> CriarCartao() =>
        (await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 5000, 5), _ct)).Id;

    private async Task<LancamentoDto> Adicionar(string competencia, NovoLancamentoRequest request)
    {
        var antes = (await Mes(competencia)).Lancamentos.Select(l => l.Id).ToHashSet();
        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, competencia, request, _ct);
        return mes.Lancamentos.Single(l => !antes.Contains(l.Id));
    }

    private Task Atualizar(string competencia, LancamentoDto l, decimal valor, bool? recorrente = null) =>
        Servico().AtualizarLancamentoAsync(_amb.UsuarioId, competencia, l.Id, new AtualizarLancamentoRequest(
            l.Descricao, valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas, null, recorrente ?? l.Recorrente, l.TagId), _ct);

    private Task Remover(string competencia, Guid id) =>
        Servico().RemoverLancamentoAsync(_amb.UsuarioId, competencia, id, _ct);

    private static NovoLancamentoRequest Notebook(Guid cartao, int parcela = 1, decimal valor = 450, int mes = 10) =>
        new(CategoriaLancamento.CartaoCredito, "Notebook", valor, new DateOnly(2026, mes, 18), cartao, parcela, 4);

    private static NovoLancamentoRequest Aluguel(decimal valor = 1500, bool recorrente = true, int mes = 10) =>
        new(CategoriaLancamento.GastoFixo, "Aluguel", valor, new DateOnly(2026, mes, 5), null, null, null, Recorrente: recorrente);

    [Fact]
    public async Task Parcela_entra_em_todos_os_meses_salvos_ate_a_ultima()
    {
        var cartao = await CriarCartao();
        foreach (var mes in new[] { "2026-11", "2026-12", "2027-01", "2027-02" }) await SalvarMes(mes);

        await Adicionar("2026-10", Notebook(cartao));

        var novembro = Assert.Single((await Mes("2026-11")).Lancamentos);
        Assert.Equal(2, novembro.ParcelaAtual);
        Assert.Equal(new DateOnly(2026, 11, 18), novembro.Data);
        Assert.Equal(450, (await Mes("2026-11")).Totais.Gastos);
        Assert.Equal(3, Assert.Single((await Mes("2026-12")).Lancamentos).ParcelaAtual);
        Assert.Equal(4, Assert.Single((await Mes("2027-01")).Lancamentos).ParcelaAtual);
        Assert.Empty((await Mes("2027-02")).Lancamentos);
    }

    [Fact]
    public async Task Atravessa_mes_nao_salvo_no_meio()
    {
        var cartao = await CriarCartao();
        await SalvarMes("2026-12");

        await Adicionar("2026-10", Notebook(cartao));

        Assert.False((await Mes("2026-11")).Salvo);
        Assert.Equal(2, Assert.Single((await Mes("2026-11")).Lancamentos).ParcelaAtual);
        Assert.Equal(3, Assert.Single((await Mes("2026-12")).Lancamentos).ParcelaAtual);
    }

    [Fact]
    public async Task Gasto_recorrente_entra_no_mes_salvo_e_avulso_nao()
    {
        await SalvarMes("2026-11");

        await Adicionar("2026-10", Aluguel());
        await Adicionar("2026-10", new(CategoriaLancamento.GastoFixo, "Conserto", 90, new DateOnly(2026, 10, 7), null, null, null));

        Assert.Equal("Aluguel", Assert.Single((await Mes("2026-11")).Lancamentos).Descricao);
    }

    [Fact]
    public async Task Marcar_e_desmarcar_repetir_depois_acompanha_o_mes_salvo()
    {
        await SalvarMes("2026-11");
        var aluguel = await Adicionar("2026-10", Aluguel(recorrente: false));
        Assert.Empty((await Mes("2026-11")).Lancamentos);

        await Atualizar("2026-10", aluguel, 1500, recorrente: true);
        Assert.Single((await Mes("2026-11")).Lancamentos);

        await Atualizar("2026-10", aluguel, 1500, recorrente: false);
        Assert.Empty((await Mes("2026-11")).Lancamentos);
    }

    [Fact]
    public async Task Corrigir_o_valor_acompanha_as_copias()
    {
        var cartao = await CriarCartao();
        await SalvarMes("2026-11");
        await SalvarMes("2026-12");
        var notebook = await Adicionar("2026-10", Notebook(cartao));

        await Atualizar("2026-10", notebook, 480);

        Assert.Equal(480, Assert.Single((await Mes("2026-11")).Lancamentos).Valor);
        Assert.Equal(480, Assert.Single((await Mes("2026-12")).Lancamentos).Valor);
    }

    [Fact]
    public async Task Apagar_e_desfazer_nao_deixa_sobra_nem_duplica()
    {
        var cartao = await CriarCartao();
        await SalvarMes("2026-11");
        var notebook = await Adicionar("2026-10", Notebook(cartao));

        await Remover("2026-10", notebook.Id);
        Assert.Empty((await Mes("2026-11")).Lancamentos);

        // "Desfazer" do app: inclui de novo, com outro ID
        await Adicionar("2026-10", Notebook(cartao));
        Assert.Single((await Mes("2026-11")).Lancamentos);
    }

    [Fact]
    public async Task Copia_editada_a_mao_nao_e_alterada_nem_apagada()
    {
        await SalvarMes("2026-11");
        await SalvarMes("2026-12");
        var aluguel = await Adicionar("2026-10", Aluguel());
        await Atualizar("2026-11", Assert.Single((await Mes("2026-11")).Lancamentos), 1600);

        await Atualizar("2026-10", aluguel, 1400);
        Assert.Equal(1600, Assert.Single((await Mes("2026-11")).Lancamentos).Valor);
        // Dezembro segue novembro, que é o mês anterior a ele
        Assert.Equal(1600, Assert.Single((await Mes("2026-12")).Lancamentos).Valor);

        await Remover("2026-10", aluguel.Id);
        Assert.Equal(1600, Assert.Single((await Mes("2026-11")).Lancamentos).Valor);

        // Desfazer também não duplica o que ficou
        await Adicionar("2026-10", Aluguel(1400));
        Assert.Equal(1600, Assert.Single((await Mes("2026-11")).Lancamentos).Valor);
    }

    [Fact]
    public async Task Copia_apagada_a_mao_nao_volta_quando_o_original_e_corrigido()
    {
        await SalvarMes("2026-11");
        var aluguel = await Adicionar("2026-10", Aluguel());
        await Remover("2026-11", Assert.Single((await Mes("2026-11")).Lancamentos).Id);

        await Atualizar("2026-10", aluguel, 1400);

        Assert.Empty((await Mes("2026-11")).Lancamentos);
    }

    [Fact]
    public async Task Parcela_que_o_usuario_ja_tinha_lancado_a_mao_nao_duplica()
    {
        var cartao = await CriarCartao();
        await Adicionar("2026-11", Notebook(cartao, parcela: 2, valor: 449.99m, mes: 11));

        await Adicionar("2026-10", Notebook(cartao));

        Assert.Equal(449.99m, Assert.Single((await Mes("2026-11")).Lancamentos).Valor);
    }

    [Fact]
    public async Task Duas_compras_iguais_continuam_sendo_duas()
    {
        var cartao = await CriarCartao();
        await SalvarMes("2026-11");

        await Adicionar("2026-10", Notebook(cartao));
        await Adicionar("2026-10", Notebook(cartao));

        Assert.Equal(2, (await Mes("2026-11")).Lancamentos.Count);
    }

    [Fact]
    public async Task Grupo_recorrente_acompanha_com_os_itens()
    {
        await SalvarMes("2026-11");
        NovoLancamentoRequest Grupo(decimal luz) => new(CategoriaLancamento.Compartilhado, "Contas da casa", 0, new DateOnly(2026, 10, 10),
            null, null, null, [new("Luz", luz, new DateOnly(2026, 10, 10)), new("Água", 80, new DateOnly(2026, 10, 10))], Recorrente: true);
        var grupo = await Adicionar("2026-10", Grupo(200));
        Assert.Equal(280, Assert.Single((await Mes("2026-11")).Lancamentos).Valor);

        await Servico().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", grupo.Id, new AtualizarLancamentoRequest(
            grupo.Descricao, 0, grupo.Data, null, null, null, Grupo(250).Itens, true), _ct);

        var copia = Assert.Single((await Mes("2026-11")).Lancamentos);
        Assert.Equal(330, copia.Valor);
        Assert.Equal(2, copia.Itens.Count);
        Assert.All(copia.Itens, i => Assert.Equal(new DateOnly(2026, 11, 10), i.Data));
    }

    [Fact]
    public async Task Compartilhado_parcelado_e_marcado_para_repetir_gera_uma_copia_so()
    {
        var cartao = await CriarCartao();
        await Adicionar("2026-10", new(CategoriaLancamento.Compartilhado, "Sofá", 300, new DateOnly(2026, 10, 8), cartao, 1, 3, Recorrente: true));

        Assert.Equal(2, Assert.Single((await Mes("2026-11")).Lancamentos).ParcelaAtual);
        await SalvarMes("2026-11");
        Assert.Equal(2, Assert.Single((await Mes("2026-11")).Lancamentos).ParcelaAtual);
    }

    [Fact]
    public async Task Meses_anteriores_nao_mudam()
    {
        var cartao = await CriarCartao();
        await SalvarMes("2026-09");
        await SalvarMes("2026-10");

        await Adicionar("2026-10", Notebook(cartao));

        Assert.Empty((await Mes("2026-09")).Lancamentos);
    }
}
