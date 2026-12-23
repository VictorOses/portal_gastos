using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.Extensions.Logging.Abstractions;

namespace ApiPortalGastos.Tests;

/// <summary>Onde a compra foi feita: chega pelo atalho do iPhone, fica no aviso pendente e passa para o lançamento.</summary>
public class LocalDaCompraTests
{
    private const string Frase = "Compra aprovada de R$ 19,90 em LOJA EXEMPLO no dia 15/12/2026 às 13:24 no seu cartão Exemplo.";
    private const string DoIphone = "Rua Exemplo, 100\nCentro\nSão Paulo SP\n01000-000\nBrasil";
    private const string Limpo = "Rua Exemplo, 100\nCentro\nSão Paulo SP";

    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private CapturaService Capturas() =>
        new(_amb.NovoContexto(), new PushService(_amb.NovoContexto(), new PushConfig(null, null), NullLogger<PushService>.Instance));
    private MesService Meses() => new(_amb.NovoContexto());

    private async Task<string> NovaChaveAsync() => (await new ChaveDeCapturaService(_amb.NovoContexto()).GerarAsync(_amb.UsuarioId, _ct)).Chave;
    private async Task<CompraDetectadaDto> AvisoAsync() => Assert.Single(await Capturas().ListarAsync(_amb.UsuarioId, _ct));
    private Task<MesDto> Mes(string competencia) => Meses().ObterAsync(_amb.UsuarioId, competencia, _ct);

    private async Task<LancamentoDto> LancarAsync(NovoLancamentoRequest request) =>
        Assert.Single((await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", request, _ct)).Lancamentos);

    private Task<MesDto> AtualizarAsync(string competencia, LancamentoDto l, string? local, decimal? valor = null) =>
        Meses().AtualizarLancamentoAsync(_amb.UsuarioId, competencia, l.Id, new AtualizarLancamentoRequest(
            l.Descricao, valor ?? l.Valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas, null, l.Recorrente, l.TagId, Local: local), _ct);

    private static NovoLancamentoRequest Cafe(string? local = DoIphone) =>
        new(CategoriaLancamento.GastoExtra, "Café", 18.5m, new DateOnly(2026, 10, 3), null, null, null, Local: local);

    private static NovoLancamentoRequest Aluguel() =>
        new(CategoriaLancamento.GastoFixo, "Aluguel", 1500, new DateOnly(2026, 10, 5), null, null, null, Recorrente: true, Local: DoIphone);

    [Theory]
    [InlineData(DoIphone, Limpo)]
    [InlineData("Rua Exemplo, 100\r\nCentro\r\nSão Paulo SP 01000-000\r\nBrazil\r\n", Limpo)]
    [InlineData("  Rua Exemplo, 100, Centro  ", "Rua Exemplo, 100, Centro")]
    [InlineData("01000-000\nBrasil", null)]
    [InlineData("  \n ", null)]
    [InlineData(null, null)]
    public void Tira_o_cep_e_o_pais(string? texto, string? esperado) => Assert.Equal(esperado, LocalDaCompra.Limpar(texto));

    [Fact]
    public void Local_comprido_demais_e_cortado_sem_dar_erro() =>
        Assert.Equal(LocalDaCompra.TamanhoMaximo, LocalDaCompra.Limpar(new string('a', 5000))!.Length);

    [Fact]
    public async Task Aviso_guarda_o_local()
    {
        await Capturas().ReceberAsync(await NovaChaveAsync(), Frase, DoIphone, _ct);

        Assert.Equal(Limpo, (await AvisoAsync()).Local);
    }

    [Fact]
    public async Task Segundo_envio_completa_o_local_que_faltava_e_nao_troca_o_que_ja_tem()
    {
        var chave = await NovaChaveAsync();
        await Capturas().ReceberAsync(chave, Frase, null, _ct);
        Assert.Null((await AvisoAsync()).Local);

        var segundo = await Capturas().ReceberAsync(chave, Frase, DoIphone, _ct);
        Assert.Equal(EstadoDaCaptura.Duplicada, segundo.Estado);
        Assert.Equal(Limpo, (await AvisoAsync()).Local);

        await Capturas().ReceberAsync(chave, Frase, "Outro lugar", _ct);
        await Capturas().ReceberAsync(chave, Frase, null, _ct);
        Assert.Equal(Limpo, (await AvisoAsync()).Local);
    }

    [Theory]
    [InlineData(StatusCompraDetectada.Incluida)]
    [InlineData(StatusCompraDetectada.Descartada)]
    public async Task Aviso_tratado_nao_guarda_o_local(StatusCompraDetectada status)
    {
        var chave = await NovaChaveAsync();
        await Capturas().ReceberAsync(chave, Frase, DoIphone, _ct);
        var id = (await AvisoAsync()).Id;

        Assert.Null((await Capturas().DefinirStatusAsync(_amb.UsuarioId, id, status, _ct)).Local);
        await Capturas().ReceberAsync(chave, Frase, DoIphone, _ct);
        Assert.Null((await AvisoAsync()).Local);

        // Desfazer: volta a pendente e o app devolve o local
        await Capturas().DefinirStatusAsync(_amb.UsuarioId, id, StatusCompraDetectada.Pendente, _ct);
        Assert.Equal(Limpo, (await Capturas().DefinirLocalAsync(_amb.UsuarioId, id, Limpo, _ct)).Local);
    }

    [Fact]
    public async Task Local_do_aviso_pode_ser_apagado_so_pelo_dono()
    {
        await Capturas().ReceberAsync(await NovaChaveAsync(), Frase, DoIphone, _ct);
        var id = (await AvisoAsync()).Id;

        await Assert.ThrowsAsync<NaoEncontradoException>(() => Capturas().DefinirLocalAsync(Guid.NewGuid(), id, null, _ct));
        Assert.Equal(Limpo, (await AvisoAsync()).Local);

        await Capturas().DefinirLocalAsync(_amb.UsuarioId, id, null, _ct);
        Assert.Null((await AvisoAsync()).Local);
    }

    [Fact]
    public async Task Editar_sem_informar_mantem_o_local_e_vazio_apaga()
    {
        var cafe = await LancarAsync(Cafe());
        Assert.Equal(Limpo, cafe.Local);

        var editado = Assert.Single((await AtualizarAsync("2026-10", cafe, local: null, valor: 20)).Lancamentos);
        Assert.Equal((20m, Limpo), (editado.Valor, editado.Local));

        Assert.Null(Assert.Single((await AtualizarAsync("2026-10", cafe, local: "")).Lancamentos).Local);
    }

    [Fact]
    public async Task Parcela_do_mes_seguinte_nao_repete_o_local()
    {
        var cartao = await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 5000, 5), _ct);
        await Meses().AtualizarAsync(_amb.UsuarioId, "2026-12", new AtualizarMesRequest(5000, 400), _ct);

        await LancarAsync(new(CategoriaLancamento.CartaoCredito, "Fone", 120, new DateOnly(2026, 10, 3), cartao.Id, 1, 3, Local: DoIphone));

        // Novembro é derivado; dezembro já estava salvo
        Assert.Null(Assert.Single((await Mes("2026-11")).Lancamentos).Local);
        Assert.Null(Assert.Single((await Mes("2026-12")).Lancamentos).Local);
    }

    [Fact]
    public async Task Copia_com_local_proprio_continua_acompanhando_o_original()
    {
        var aluguel = await LancarAsync(Aluguel());
        var copia = Assert.Single((await Mes("2026-11")).Lancamentos);
        await AtualizarAsync("2026-11", copia, local: "Rua da Cópia, 1");

        await AtualizarAsync("2026-10", aluguel, local: null, valor: 1600);

        copia = Assert.Single((await Mes("2026-11")).Lancamentos);
        Assert.Equal((1600m, "Rua da Cópia, 1"), (copia.Valor, copia.Local));
    }

    [Fact]
    public async Task Local_volta_do_backup()
    {
        await LancarAsync(Cafe());
        var destino = new Ambiente();

        var arquivo = await new BackupService(_amb.NovoContexto()).ExportarAsync(_amb.UsuarioId, _ct);
        await new BackupService(destino.NovoContexto()).ImportarAsync(destino.UsuarioId, arquivo, false, _ct);

        var mes = await new MesService(destino.NovoContexto()).ObterAsync(destino.UsuarioId, "2026-10", _ct);
        Assert.Equal(Limpo, Assert.Single(mes.Lancamentos).Local);
    }
}
