using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas.Captura;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

public class IdentificacaoDeCartaoTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private CartaoService Servico() => new(_amb.NovoContexto());

    private Task<CartaoDto> Criar(string nome, params string[] identificacoes) =>
        Servico().CriarAsync(_amb.UsuarioId, new CartaoRequest(nome, 1000, 5, identificacoes), _ct);

    private async Task<IReadOnlyList<string>> IdentificacoesDe(Guid id) =>
        (await Servico().ListarAsync(_amb.UsuarioId, _ct)).Single(c => c.Id == id).Identificacoes;

    [Fact]
    public async Task Cartao_guarda_varias_identificacoes_sem_repetir()
    {
        var criado = await Criar("Nubank", " 1234 ", "5678", "1234", "Cartão  Exemplo", "cartao exemplo");

        Assert.Equal(["1234", "5678", "Cartão Exemplo"], criado.Identificacoes.Order(StringComparer.Ordinal));
        Assert.Equal(3, (await IdentificacoesDe(criado.Id)).Count);
    }

    [Fact]
    public async Task Editar_sem_mandar_identificacoes_mantem_e_lista_vazia_apaga()
    {
        var criado = await Criar("Nubank", "1234");

        var mantido = await Servico().AtualizarAsync(_amb.UsuarioId, criado.Id, new CartaoRequest("Nu", 1, 1), _ct);
        Assert.Equal(["1234"], mantido.Identificacoes);

        var trocado = await Servico().AtualizarAsync(_amb.UsuarioId, criado.Id, new CartaoRequest("Nu", 1, 1, ["9999"]), _ct);
        Assert.Equal(["9999"], trocado.Identificacoes);

        await Servico().AtualizarAsync(_amb.UsuarioId, criado.Id, new CartaoRequest("Nu", 1, 1, []), _ct);
        Assert.Empty(await IdentificacoesDe(criado.Id));
    }

    [Fact]
    public async Task Cadastro_nao_toma_identificacao_de_cartao_ativo_mas_reaproveita_a_de_excluido()
    {
        var nubank = await Criar("Nubank", "1234");

        var erro = await Assert.ThrowsAsync<RegraDeNegocioException>(() => Criar("Inter", "1234"));
        Assert.Contains("Nubank", erro.Message);
        Assert.Single(await Servico().ListarAsync(_amb.UsuarioId, _ct));

        await Servico().RemoverAsync(_amb.UsuarioId, nubank.Id, _ct);
        Assert.Equal(["1234"], (await Criar("Inter", "1234")).Identificacoes);
    }

    [Fact]
    public async Task Identificar_aprende_e_corrige_uma_escolha_errada()
    {
        var nubank = await Criar("Nubank");
        var inter = await Criar("Inter");

        await Servico().IdentificarAsync(_amb.UsuarioId, nubank.Id, "1234", _ct);
        await Servico().IdentificarAsync(_amb.UsuarioId, nubank.Id, "1234", _ct);
        Assert.Equal(["1234"], await IdentificacoesDe(nubank.Id));

        var cartoes = await Servico().IdentificarAsync(_amb.UsuarioId, inter.Id, "1234", _ct);
        Assert.Empty(cartoes.Single(c => c.Id == nubank.Id).Identificacoes);
        Assert.Equal(["1234"], cartoes.Single(c => c.Id == inter.Id).Identificacoes);
    }

    [Fact]
    public async Task Nao_identifica_cartao_excluido_nem_de_outra_conta()
    {
        var criado = await Criar("Nubank");
        await Assert.ThrowsAsync<NaoEncontradoException>(() => Servico().IdentificarAsync(Guid.NewGuid(), criado.Id, "1234", _ct));

        await Servico().RemoverAsync(_amb.UsuarioId, criado.Id, _ct);
        await Assert.ThrowsAsync<NaoEncontradoException>(() => Servico().IdentificarAsync(_amb.UsuarioId, criado.Id, "1234", _ct));
    }

    [Theory]
    [InlineData("")]
    [InlineData("123")]
    [InlineData("5555 4444 3333 1234")]
    [InlineData("Nubank 5555444433331234")]
    public async Task Recusa_identificacao_vazia_curta_ou_com_o_numero_completo(string texto)
    {
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Criar("Nubank", texto));
        Assert.Empty(await Servico().ListarAsync(_amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Cada_cartao_tem_um_limite_de_identificacoes()
    {
        var dez = Enumerable.Range(1000, IdentificacaoDeCartao.MaximoPorCartao).Select(n => n.ToString()).ToArray();
        var criado = await Criar("Nubank", dez);

        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().IdentificarAsync(_amb.UsuarioId, criado.Id, "2000", _ct));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Criar("Inter", [.. dez.Select(d => $"X{d}"), "2000"]));
    }

    [Theory]
    [InlineData("no seu cartão Exemplo Gold. Boas compras.", "Exemplo Gold")]
    [InlineData("no seu cartão de crédito Exemplo.", "Exemplo")]
    [InlineData("no seu cartão de crédito.", null)]
    [InlineData("no seu cartão final 1234.", null)]
    [InlineData("com o seu cartão.", null)]
    public void Le_o_nome_do_cartao_depois_da_hora(string fim, string? esperado)
    {
        var compra = LeitorDeNotificacaoBancaria.Ler($"Compra aprovada de R$ 19,90 em LOJA EXEMPLO no dia 21/12 às 12:31 {fim}", new DateOnly(2026, 12, 21));

        Assert.NotNull(compra);
        Assert.Equal(("LOJA EXEMPLO", esperado), (compra.Loja, compra.NomeDoCartao));
    }

    [Fact]
    public void Aviso_com_final_ou_com_nome_estranho_nao_guarda_o_nome()
    {
        CompraDetectada Aviso(string final, string nome) => new(_amb.UsuarioId, "LOJA", 5, new DateOnly(2026, 12, 1), new TimeOnly(8, 0), final, nomeDoCartao: nome);

        Assert.Equal("Exemplo", Aviso("", " Exemplo ").NomeDoCartao);
        Assert.Null(Aviso("1234", "Exemplo").NomeDoCartao);
        Assert.Null(Aviso("", "5555444433331234").NomeDoCartao);
        Assert.Null(Aviso("", new string('x', 61)).NomeDoCartao);
    }

    [Fact]
    public async Task Backup_leva_as_identificacoes_para_os_cartoes_novos()
    {
        await Criar("Nubank", "1234", "Exemplo");
        var arquivo = await new BackupService(_amb.NovoContexto()).ExportarAsync(_amb.UsuarioId, _ct);

        await new BackupService(_amb.NovoContexto()).ImportarAsync(_amb.UsuarioId, arquivo, substituir: true, _ct);

        var cartao = Assert.Single(await Servico().ListarAsync(_amb.UsuarioId, _ct));
        Assert.Equal(["1234", "Exemplo"], cartao.Identificacoes.Order(StringComparer.Ordinal));
        Assert.Equal(2, await _amb.NovoContexto().IdentificacoesDeCartao.CountAsync(_ct));
    }
}
