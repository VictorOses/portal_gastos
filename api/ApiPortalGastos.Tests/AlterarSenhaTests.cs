using System.Net;
using System.Net.Http.Json;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.Tests;

/// <summary>PATCH /api/auth/senha: só o próprio usuário logado altera a própria senha.</summary>
public class AlterarSenhaTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<(HttpClient Client, string Email)> ClienteAutenticadoAsync(string senha = "segredo1")
    {
        var client = factory.CreateClient();
        var email = $"{Guid.NewGuid():N}@exemplo.com";

        using (var scope = factory.Services.CreateScope())
        {
            var auth = scope.ServiceProvider.GetRequiredService<AuthService>();
            await auth.RegistrarAsync(new RegistrarRequest("Teste", email, senha), CancellationToken.None);
        }

        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha })).EnsureSuccessStatusCode();
        return (client, email);
    }

    [Fact]
    public async Task Sem_autenticacao_devolve_401()
    {
        var resposta = await factory.CreateClient().PatchAsJsonAsync("/api/auth/senha",
            new { senhaAtual = "segredo1", novaSenha = "segredo2" });

        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
    }

    [Fact]
    public async Task Altera_senha_e_login_com_a_nova_funciona()
    {
        var (client, email) = await ClienteAutenticadoAsync();

        var resposta = await client.PatchAsJsonAsync("/api/auth/senha",
            new { senhaAtual = "segredo1", novaSenha = "segredo2" });
        Assert.Equal(HttpStatusCode.NoContent, resposta.StatusCode);

        var loginAntiga = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email, senha = "segredo1" });
        Assert.Equal(HttpStatusCode.Unauthorized, loginAntiga.StatusCode);

        var loginNova = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email, senha = "segredo2" });
        Assert.Equal(HttpStatusCode.OK, loginNova.StatusCode);
    }

    [Fact]
    public async Task Senha_atual_incorreta_devolve_400()
    {
        var (client, _) = await ClienteAutenticadoAsync();

        var resposta = await client.PatchAsJsonAsync("/api/auth/senha",
            new { senhaAtual = "errada", novaSenha = "segredo2" });

        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }

    [Fact]
    public async Task Nova_senha_menor_que_8_caracteres_devolve_400()
    {
        var (client, _) = await ClienteAutenticadoAsync();

        var resposta = await client.PatchAsJsonAsync("/api/auth/senha",
            new { senhaAtual = "segredo1", novaSenha = "curta12" });

        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }

    [Fact]
    public async Task Nova_senha_igual_a_atual_devolve_400()
    {
        var (client, _) = await ClienteAutenticadoAsync();

        var resposta = await client.PatchAsJsonAsync("/api/auth/senha",
            new { senhaAtual = "segredo1", novaSenha = "segredo1" });

        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }
}
