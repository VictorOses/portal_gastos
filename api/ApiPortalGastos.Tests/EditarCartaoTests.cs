using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

public class EditarCartaoTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private CartaoService Servico() => new(_amb.NovoContexto());

    [Fact]
    public async Task Editar_troca_nome_limite_e_fechamento_mantendo_o_mesmo_cartao()
    {
        var criado = await Servico().CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), _ct);

        await Servico().AtualizarAsync(_amb.UsuarioId, criado.Id, new CartaoRequest("  Inter  ", 2500.5m, 12), _ct);

        var salvo = Assert.Single(await Servico().ListarAsync(_amb.UsuarioId, _ct));
        Assert.Equal(new CartaoDto(criado.Id, "Inter", 2500.5m, 12), salvo);
    }

    [Theory]
    [InlineData(" ", 100, 5)]
    [InlineData("Inter", -1, 5)]
    [InlineData("Inter", 100, 0)]
    [InlineData("Inter", 100, 32)]
    public async Task Edicao_invalida_nao_muda_o_cartao(string nome, int limite, int dia)
    {
        var criado = await Servico().CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), _ct);

        await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AtualizarAsync(_amb.UsuarioId, criado.Id, new CartaoRequest(nome, limite, dia), _ct));

        Assert.Equal(criado, Assert.Single(await Servico().ListarAsync(_amb.UsuarioId, _ct)));
    }

    [Fact]
    public async Task Nao_edita_cartao_de_outro_usuario()
    {
        var criado = await Servico().CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), _ct);

        await Assert.ThrowsAsync<NaoEncontradoException>(() =>
            Servico().AtualizarAsync(Guid.NewGuid(), criado.Id, new CartaoRequest("Inter", 1, 1), _ct));
    }
}
