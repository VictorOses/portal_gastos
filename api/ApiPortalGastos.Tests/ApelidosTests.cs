using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using ApiPortalGastos.Infra.Data.Arquivos;

namespace ApiPortalGastos.Tests;

public class ChaveDoApelidoTests
{
    [Theory]
    [InlineData("METRO*1234", "metro")]
    [InlineData("  Metrô #99 ", "metro")]
    [InlineData("LOJAEXEMPLO*MKTPL", "lojaexemplo mktpl")]
    [InlineData("1234", "1234")]
    public void Chave_ignora_acentos_numeros_e_sinais(string descricao, string esperada) =>
        Assert.Equal(esperada, ApelidoDeLoja.GerarChave(descricao));
}

/// <summary>Vínculos usados na conferência. Dados fictícios.</summary>
public class ApelidoServiceTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private ApelidoService Apelidos() => new(_amb.NovoContexto());

    private Task<ApelidoDto> SalvarAsync(string descricao, string? nome = null, bool ignorar = false) =>
        Apelidos().SalvarAsync(_amb.UsuarioId, new ApelidoRequest(descricao, nome, Ignorar: ignorar), _ct);

    private async Task<Guid> CartaoAsync() =>
        (await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Cartão", 1000, 5), _ct)).Id;

    private Task LancarAsync(Guid cartao, string descricao, decimal valor) =>
        new MesService(_amb.NovoContexto()).AdicionarLancamentoAsync(_amb.UsuarioId, "2026-11",
            new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, descricao, valor, new DateOnly(2026, 11, 10), cartao, null, null), _ct);

    private Task<AnaliseFaturaDto> AnalisarAsync(Guid cartao, IReadOnlyList<VinculoTemporarioRequest>? temporarios, params string[] linhas) =>
        new FaturaService(_amb.NovoContexto(), new ExtratorDePdfPig()).AnalisarAsync(_amb.UsuarioId,
            new AnalisarFaturaRequest(cartao, "2026-11", string.Join("\n", ["date,title,amount", .. linhas]), VinculosDaConferencia: temporarios), _ct);

    [Fact]
    public async Task Vinculo_faz_a_descricao_da_fatura_ser_reconhecida()
    {
        var cartao = await CartaoAsync();
        await LancarAsync(cartao, "Presente", 45m);
        const string linha = "2026-11-10,XPTO*MKTPL,45.00";
        Assert.Equal(SituacaoConciliacao.Possivel, Assert.Single((await AnalisarAsync(cartao, null, linha)).Compras).Situacao);

        await SalvarAsync("XPTO*MKTPL", "Presente");
        var compra = Assert.Single((await AnalisarAsync(cartao, null, linha)).Compras);

        Assert.Equal(SituacaoConciliacao.Encontrada, compra.Situacao);
        Assert.Equal("XPTO*MKTPL", compra.Descricao);
        Assert.Equal("Presente", compra.Vinculo!.NomeNoApp);
    }

    [Fact]
    public async Task Vinculo_nao_aceita_valor_diferente_como_conferido()
    {
        var cartao = await CartaoAsync();
        await LancarAsync(cartao, "Transporte", 10.80m);
        await SalvarAsync("XPTO*BILHETE", "Transporte");

        var analise = await AnalisarAsync(cartao, null, "2026-11-10,XPTO*BILHETE,16.20");

        Assert.Equal(SituacaoConciliacao.Parcial, Assert.Single(analise.Compras).Situacao);
        Assert.Equal(5.40m, Assert.Single(analise.Grupos).Diferenca);
    }

    [Fact]
    public async Task Ignorado_nao_disputa_lancamento_nem_entra_nos_pendentes()
    {
        var cartao = await CartaoAsync();
        await LancarAsync(cartao, "Padaria", 20m);
        await SalvarAsync("XPTO TARIFA", ignorar: true);

        var analise = await AnalisarAsync(cartao, null, "2026-11-10,XPTO TARIFA,20.00", "2026-11-10,Padaria,20.00");

        Assert.True(analise.Compras[0].Vinculo!.Ignorar);
        Assert.Equal(SituacaoConciliacao.Encontrada, analise.Compras[1].Situacao);
        Assert.Equal(0m, analise.Resumo.Pendente);
    }

    [Fact]
    public async Task Vinculo_da_conferencia_nao_e_salvo()
    {
        var cartao = await CartaoAsync();
        await LancarAsync(cartao, "Presente", 45m);

        var analise = await AnalisarAsync(cartao, [new VinculoTemporarioRequest("XPTO*MKTPL", "Presente")], "2026-11-10,XPTO*MKTPL,45.00");

        Assert.Equal(SituacaoConciliacao.Encontrada, Assert.Single(analise.Compras).Situacao);
        Assert.Null(analise.Compras[0].Vinculo!.Id);
        Assert.Empty(await Apelidos().ListarAsync(_amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Mesma_loja_substitui_o_vinculo_e_ignorar_mantem_o_nome()
    {
        var primeiro = await SalvarAsync("XPTO*1", "Um");
        await SalvarAsync("XPTO*2", "Dois");
        var ignorado = await SalvarAsync("XPTO*3", ignorar: true);

        Assert.Equal(primeiro.Id, ignorado.Id);
        Assert.Equal(("Dois", true), (ignorado.NomeNoApp, ignorado.Ignorar));
        Assert.Single(await Apelidos().ListarAsync(_amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Vinculo_e_de_cada_usuario()
    {
        var meu = await SalvarAsync("XPTO", "Meu");

        Assert.Empty(await Apelidos().ListarAsync(Guid.NewGuid(), _ct));
        await Assert.ThrowsAsync<NaoEncontradoException>(() => Apelidos().RemoverAsync(Guid.NewGuid(), meu.Id!.Value, _ct));
        await Apelidos().RemoverAsync(_amb.UsuarioId, meu.Id!.Value, _ct);
        Assert.Empty(await Apelidos().ListarAsync(_amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Vincular_exige_nome()
    {
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => SalvarAsync("XPTO"));
    }
}
