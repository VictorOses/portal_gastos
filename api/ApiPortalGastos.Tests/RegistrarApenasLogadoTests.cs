using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.Tests;

/// <summary>Cadastro não é público: só quem já está logado pode criar uma conta nova.</summary>
public class RegistrarApenasLogadoTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Registrar_sem_estar_logado_e_recusado()
    {
        var client = factory.CreateClient();

        var resposta = await client.PostAsJsonAsync("/api/auth/registrar",
            new { nome = "Anônimo", email = $"{Guid.NewGuid():N}@exemplo.com", senha = "123456" });

        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
    }

    [Fact]
    public async Task Usuario_comum_logado_nao_consegue_registrar_conta()
    {
        var client = factory.CreateClient();
        var email = $"{Guid.NewGuid():N}@exemplo.com";

        using (var scope = factory.Services.CreateScope())
        {
            var auth = scope.ServiceProvider.GetRequiredService<Application.Servicos.AuthService>();
            await auth.RegistrarAsync(new Application.Dtos.RegistrarRequest("Comum", email, "123456"), CancellationToken.None);
        }
        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha = "123456" })).EnsureSuccessStatusCode();

        var resposta = await client.PostAsJsonAsync("/api/auth/registrar", new { nome = "Convidado", email = $"{Guid.NewGuid():N}@exemplo.com", senha = "123456" });

        Assert.Equal(HttpStatusCode.Forbidden, resposta.StatusCode);
    }

    [Fact]
    public async Task Administrador_consegue_registrar_outra_conta_sem_perder_a_propria_sessao()
    {
        var client = factory.CreateClient();
        var emailCriador = $"{Guid.NewGuid():N}@exemplo.com";
        var emailNovaConta = $"{Guid.NewGuid():N}@exemplo.com";

        using (var scope = factory.Services.CreateScope())
        {
            var auth = scope.ServiceProvider.GetRequiredService<Application.Servicos.AuthService>();
            await auth.RegistrarAsync(new Application.Dtos.RegistrarRequest("Criador", emailCriador, "123456", true), CancellationToken.None);
        }
        (await client.PostAsJsonAsync("/api/auth/login", new { email = emailCriador, senha = "123456" })).EnsureSuccessStatusCode();

        var resposta = await client.PostAsJsonAsync("/api/auth/registrar", new { nome = "Convidado", email = emailNovaConta, senha = "123456" });
        resposta.EnsureSuccessStatusCode();

        // A sessão continua sendo a do criador, não a da conta nova
        var eu = await client.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/auth/eu");
        Assert.Equal(emailCriador, eu.GetProperty("email").GetString());
    }
}
