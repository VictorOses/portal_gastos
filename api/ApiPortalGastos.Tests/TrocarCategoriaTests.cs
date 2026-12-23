using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

/// <summary>Editar um lançamento também pode trocar a categoria dele; valem as regras da nova.</summary>
public class TrocarCategoriaTests
{
    private const string Outubro = "2026-10";
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    private Task<MesDto> Mes(string competencia) => Servico().ObterAsync(_amb.UsuarioId, competencia, _ct);

    private Task SalvarMes(string competencia) =>
        Servico().AtualizarAsync(_amb.UsuarioId, competencia, new AtualizarMesRequest(5000, 400), _ct);

    private async Task<Guid> CriarCartao() =>
        (await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 5000, 5), _ct)).Id;

    private async Task<LancamentoDto> Adicionar(CategoriaLancamento categoria, Guid? cartao = null, int? parcela = null, int? total = null, bool recorrente = false, IReadOnlyList<ItemLancamentoRequest>? itens = null) =>
        Assert.Single((await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, Outubro, new NovoLancamentoRequest(
            categoria, "Compra", 100, new DateOnly(2026, 10, 10), cartao, parcela, total, itens, recorrente), _ct)).Lancamentos);

    /// <summary>Salva o lançamento como está, mudando só o que for informado</summary>
    private Task<MesDto> Mudar(LancamentoDto l, CategoriaLancamento? categoria, bool? recorrente = null) =>
        Servico().AtualizarLancamentoAsync(_amb.UsuarioId, Outubro, l.Id, new AtualizarLancamentoRequest(
            l.Descricao, l.Valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas,
            l.Itens.Select(i => new ItemLancamentoRequest(i.Descricao, i.Valor, i.Data, i.TagId, i.CartaoId)).ToList(),
            recorrente ?? l.Recorrente, l.TagId, categoria), _ct);

    [Fact]
    public async Task Troca_a_categoria_e_mantem_o_mesmo_lancamento()
    {
        var pix = await Adicionar(CategoriaLancamento.Pix);

        await Mudar(pix, CategoriaLancamento.GastoExtra);

        var mes = await Mes(Outubro);
        var mudado = Assert.Single(mes.Lancamentos);
        Assert.Equal(pix.Id, mudado.Id);
        Assert.Equal(CategoriaLancamento.GastoExtra, mudado.Categoria);
        Assert.Equal(100, mes.Totais.Gastos);
    }

    [Fact]
    public async Task Sem_informar_a_categoria_continua_na_mesma()
    {
        var pix = await Adicionar(CategoriaLancamento.Pix);

        var mes = await Mudar(pix, categoria: null);

        Assert.Equal(CategoriaLancamento.Pix, Assert.Single(mes.Lancamentos).Categoria);
    }

    [Fact]
    public async Task Os_totais_acompanham_a_nova_categoria()
    {
        var pix = await Adicionar(CategoriaLancamento.Pix);

        var compartilhado = await Mudar(pix, CategoriaLancamento.Compartilhado);
        Assert.Equal(60, compartilhado.Totais.Gastos);

        var entrada = await Mudar(pix, CategoriaLancamento.Receita);
        Assert.Equal(0, entrada.Totais.Gastos);
        Assert.Equal(100, entrada.Totais.Receita);
    }

    [Fact]
    public async Task Valem_as_regras_da_nova_categoria_e_nada_muda_se_falhar()
    {
        var cartao = await CriarCartao();
        var pix = await Adicionar(CategoriaLancamento.Pix);
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Mudar(pix, CategoriaLancamento.CartaoCredito));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Mudar(pix with { CartaoId = cartao }, CategoriaLancamento.Receita));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Mudar(pix, CategoriaLancamento.GastoExtra, recorrente: true));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Mudar(pix with { CartaoId = cartao, ParcelaAtual = 1, TotalParcelas = 3 }, CategoriaLancamento.GastoFixo));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Mudar(pix, (CategoriaLancamento)99));

        Assert.Equal(CategoriaLancamento.Pix, Assert.Single((await Mes(Outubro)).Lancamentos).Categoria);
    }

    [Fact]
    public async Task Parcelado_do_credito_para_compartilhado_leva_as_copias_dos_meses_salvos()
    {
        await SalvarMes("2026-11");
        await SalvarMes("2026-12");
        var compra = await Adicionar(CategoriaLancamento.CartaoCredito, await CriarCartao(), 1, 3);

        await Mudar(compra, CategoriaLancamento.Compartilhado);

        foreach (var (competencia, parcela) in new[] { ("2026-11", 2), ("2026-12", 3) })
        {
            var copia = Assert.Single((await Mes(competencia)).Lancamentos);
            Assert.Equal(CategoriaLancamento.Compartilhado, copia.Categoria);
            Assert.Equal(parcela, copia.ParcelaAtual);
        }
    }

    [Fact]
    public async Task Fixo_que_vira_pix_sai_dos_meses_salvos_e_desfazer_traz_de_volta()
    {
        await SalvarMes("2026-11");
        var fixo = await Adicionar(CategoriaLancamento.GastoFixo, recorrente: true);
        Assert.Single((await Mes("2026-11")).Lancamentos);

        await Mudar(fixo, CategoriaLancamento.Pix, recorrente: false);
        Assert.Empty((await Mes("2026-11")).Lancamentos);

        await Mudar(fixo, CategoriaLancamento.GastoFixo);
        Assert.Equal(CategoriaLancamento.GastoFixo, Assert.Single((await Mes("2026-11")).Lancamentos).Categoria);
    }

    [Fact]
    public async Task Grupo_muda_de_categoria_com_os_itens()
    {
        var data = new DateOnly(2026, 10, 3);
        var grupo = await Adicionar(CategoriaLancamento.GastoExtra, itens: [new("Ida", 20, data), new("Volta", 30, data)]);

        var mudado = Assert.Single((await Mudar(grupo, CategoriaLancamento.Pix)).Lancamentos);

        Assert.Equal(CategoriaLancamento.Pix, mudado.Categoria);
        Assert.Equal(50, mudado.Valor);
        Assert.Equal(["Ida", "Volta"], mudado.Itens.Select(i => i.Descricao).Order());
    }
}
