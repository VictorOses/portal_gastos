using System.Net;
using System.Net.Http.Json;

namespace ApiPortalGastos.Tests;

/// <summary>Usa uma instância própria da API (não a compartilhada via IClassFixture) para não
/// consumir a cota de rate limiting dos demais testes de ApiHttpTests.</summary>
public class RateLimitingTests
{
    [Fact]
    public async Task Login_bloqueia_depois_de_muitas_tentativas_seguidas()
    {
        using var factory = new ApiFactory();
        var client = factory.CreateClient();

        HttpResponseMessage? ultima = null;
        for (var i = 0; i < 11; i++)
        {
            ultima = await client.PostAsJsonAsync("/api/auth/login", new { email = "naoexiste@exemplo.com", senha = "errada" });
        }

        Assert.Equal((HttpStatusCode)429, ultima!.StatusCode);
    }
}
