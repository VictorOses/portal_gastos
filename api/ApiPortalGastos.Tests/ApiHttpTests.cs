using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Infra.Data.Contexto;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.Tests;

/// <summary>Sobe a API inteira (rotas, JWT, JSON) com banco em memória no lugar do MySQL.</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string _banco = Guid.NewGuid().ToString();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:PortalGastos", "Server=127.0.0.1;Port=1;Database=nao_usado;");
        builder.ConfigureServices(services =>
        {
            services.Remove(services.Single(d => d.ServiceType == typeof(DbContextOptions<AppDbContext>)));
            services.AddDbContext<AppDbContext>(o => o
                .UseInMemoryDatabase(_banco)
                .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
            // Mesmo com a chave do Gemini nos user-secrets, os testes nunca chamam a IA
            services.AddSingleton<IInterpretadorDePergunta>(new InterpretadorFalso());
        });
    }
}

/// <summary>Garante o contrato JSON que o front (src/lib/api.ts) espera.</summary>
public class ApiHttpTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    /// <summary>
    /// Cria o usuário de teste direto pelo serviço (o registro via HTTP agora exige estar logado)
    /// e faz login normalmente para pegar o cookie de sessão.
    /// </summary>
    private async Task<HttpClient> ClienteAutenticadoAsync()
    {
        var client = factory.CreateClient();
        var email = $"{Guid.NewGuid():N}@exemplo.com";
        const string senha = "123456";

        using (var scope = factory.Services.CreateScope())
        {
            var auth = scope.ServiceProvider.GetRequiredService<AuthService>();
            await auth.RegistrarAsync(new RegistrarRequest("Teste", email, senha), CancellationToken.None);
        }

        var resposta = await client.PostAsJsonAsync("/api/auth/login", new { email, senha });
        resposta.EnsureSuccessStatusCode();
        var sessao = await resposta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(email, sessao.GetProperty("usuario").GetProperty("email").GetString());
        // O token vem num cookie httpOnly (Set-Cookie); o HttpClient de teste reenvia automaticamente.
        return client;
    }

    [Fact]
    public async Task Info_nao_expoe_credenciais_fora_do_modo_demo()
    {
        var info = await factory.CreateClient().GetFromJsonAsync<JsonElement>("/api/info");

        Assert.False(info.GetProperty("modoDemo").GetBoolean());
        Assert.Equal(JsonValueKind.Null, info.GetProperty("credenciaisDemo").ValueKind);
    }

    [Fact]
    public async Task Esconder_categoria_pelo_nome_devolve_o_mes_com_ela_oculta()
    {
        var client = await ClienteAutenticadoAsync();

        var resposta = await client.PutAsync("/api/meses/2026-10/categorias-ocultas/Pix", null);
        resposta.EnsureSuccessStatusCode();
        var mes = await resposta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pix", Assert.Single(mes.GetProperty("categoriasOcultas").EnumerateArray()).GetString());

        var mostrado = await (await client.DeleteAsync("/api/meses/2026-10/categorias-ocultas/Pix")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Empty(mostrado.GetProperty("categoriasOcultas").EnumerateArray());

        var invalida = await client.PutAsync("/api/meses/2026-10/categorias-ocultas/Inexistente", null);
        Assert.Equal(HttpStatusCode.BadRequest, invalida.StatusCode);
    }

    [Fact]
    public async Task Rotas_protegidas_exigem_token()
    {
        var resposta = await factory.CreateClient().GetAsync("/api/meses/2026-10");
        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
    }

    [Fact]
    public async Task Fluxo_completo_no_formato_do_front()
    {
        var client = await ClienteAutenticadoAsync();

        var cartao = await (await client.PostAsJsonAsync("/api/cartoes", new { nome = "Nubank", limite = 1000, diaFechamento = 5 }))
            .Content.ReadFromJsonAsync<JsonElement>();
        var cartaoId = cartao.GetProperty("id").GetString();

        var resposta = await client.PostAsJsonAsync("/api/meses/2026-10/lancamentos", new
        {
            categoria = "CartaoCredito",
            descricao = "TV",
            valor = 300.5m,
            data = "2026-10-15",
            cartaoId,
            parcelaAtual = 1,
            totalParcelas = 3,
        });
        Assert.Equal(HttpStatusCode.OK, resposta.StatusCode);
        var mes = await resposta.Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal("2026-10", mes.GetProperty("competencia").GetString());
        Assert.True(mes.GetProperty("salvo").GetBoolean());
        Assert.Equal(300.5m, mes.GetProperty("totais").GetProperty("cartao").GetDecimal());
        Assert.Equal(300.5m, mes.GetProperty("usoCartoes").GetProperty(cartaoId!).GetDecimal());

        var lancamento = mes.GetProperty("lancamentos")[0];
        Assert.Equal("CartaoCredito", lancamento.GetProperty("categoria").GetString());
        Assert.Equal("2026-10-15", lancamento.GetProperty("data").GetString());

        // Novembro (não salvo) já traz a parcela 2/3
        var novembro = await client.GetFromJsonAsync<JsonElement>("/api/meses/2026-11");
        Assert.False(novembro.GetProperty("salvo").GetBoolean());
        Assert.Equal(2, novembro.GetProperty("lancamentos")[0].GetProperty("parcelaAtual").GetInt32());

        var historico = await client.GetFromJsonAsync<JsonElement>("/api/historico?ate=2026-11&quantidade=6");
        Assert.Equal(2, historico.GetArrayLength());

        // Contrato do /insights (ver web/src/lib/api.ts)
        var insights = await client.GetFromJsonAsync<JsonElement>("/api/meses/2026-10/insights");
        Assert.True(insights.TryGetProperty("mesesComparados", out _));
        Assert.True(insights.TryGetProperty("categoriasVariacao", out _));
        Assert.True(insights.TryGetProperty("gastosPorTag", out _));
        var maiorGasto = Assert.Single(insights.GetProperty("maioresGastos").EnumerateArray());
        Assert.Equal("CartaoCredito", maiorGasto.GetProperty("categoria").GetString());
        Assert.Equal(300.5m, maiorGasto.GetProperty("valor").GetDecimal());
        Assert.True(insights.TryGetProperty("evolucaoPorCategoria", out var evolucao));
        Assert.Equal(6, evolucao.GetArrayLength());
    }

    [Fact]
    public async Task Local_da_compra_no_formato_do_atalho_e_do_front()
    {
        var client = await ClienteAutenticadoAsync();
        var chave = (await (await client.PostAsync("/api/chave-de-captura", null)).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("chave").GetString();
        const string texto = "Compra aprovada de R$ 19,90 em LOJA EXEMPLO no dia 15/12/2026 às 13:24 no seu cartão Exemplo.";
        const string local = "Rua Exemplo, 100\nCentro\nSão Paulo SP";

        async Task<string?> CapturarAsync(object corpo)
        {
            using var envio = new HttpRequestMessage(HttpMethod.Post, "/api/capturas") { Content = JsonContent.Create(corpo) };
            envio.Headers.Add("X-Chave-Captura", chave);
            var resposta = await client.SendAsync(envio);
            Assert.Equal(HttpStatusCode.OK, resposta.StatusCode);
            return (await resposta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("estado").GetString();
        }

        // O atalho avisa a compra e depois manda de novo, com o local
        Assert.Equal("Registrada", await CapturarAsync(new { texto }));
        Assert.Equal("Duplicada", await CapturarAsync(new { texto, local = $"{local}\n01000-000\nBrasil" }));
        var aviso = Assert.Single((await client.GetFromJsonAsync<JsonElement>("/api/compras-detectadas")).EnumerateArray());
        Assert.Equal(local, aviso.GetProperty("local").GetString());

        var semLocal = await client.PutAsJsonAsync($"/api/compras-detectadas/{aviso.GetProperty("id").GetString()}/local", new { local = (string?)null });
        Assert.Equal(HttpStatusCode.OK, semLocal.StatusCode);
        Assert.Equal(JsonValueKind.Null, (await semLocal.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("local").ValueKind);

        var mes = await (await client.PostAsJsonAsync("/api/meses/2026-12/lancamentos",
            new { categoria = "GastoExtra", descricao = "Loja", valor = 19.9m, data = "2026-12-15", local })).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(local, mes.GetProperty("lancamentos")[0].GetProperty("local").GetString());
        var id = mes.GetProperty("lancamentos")[0].GetProperty("id").GetString();
        mes = await (await client.PutAsJsonAsync($"/api/meses/2026-12/lancamentos/{id}",
            new { descricao = "Loja", valor = 19.9m, data = "2026-12-15", local = "" })).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(JsonValueKind.Null, mes.GetProperty("lancamentos")[0].GetProperty("local").ValueKind);
    }

    [Fact]
    public async Task Grupos_e_compartilhados_no_formato_do_front()
    {
        var client = await ClienteAutenticadoAsync();

        await client.PostAsJsonAsync("/api/meses/2026-10/lancamentos", new
        {
            categoria = "GastoExtra",
            descricao = "Uber",
            valor = 0,
            data = "2026-10-01",
            itens = new[] { new { descricao = "Ida", valor = 18.9m, data = "2026-10-02" }, new { descricao = "Volta", valor = 21.4m, data = "2026-10-02" } },
        });
        await client.PostAsJsonAsync("/api/meses/2026-10/lancamentos",
            new { categoria = "Compartilhado", descricao = "Mercado", valor = 1000, data = "2026-10-05" });
        var resposta = await client.PatchAsJsonAsync("/api/meses/2026-10", new { percentualCompartilhado = 55 });
        var mes = await resposta.Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(55, mes.GetProperty("percentualCompartilhado").GetDecimal());
        var totais = mes.GetProperty("totais");
        Assert.Equal(1000, totais.GetProperty("compartilhados").GetDecimal());
        Assert.Equal(550, totais.GetProperty("minhaParteCompartilhados").GetDecimal());
        Assert.Equal(40.3m + 550, totais.GetProperty("gastos").GetDecimal());

        var uber = mes.GetProperty("lancamentos").EnumerateArray().Single(l => l.GetProperty("descricao").GetString() == "Uber");
        Assert.Equal(40.3m, uber.GetProperty("valor").GetDecimal());
        Assert.Equal(2, uber.GetProperty("itens").GetArrayLength());
        Assert.Equal("2026-10-02", uber.GetProperty("itens")[0].GetProperty("data").GetString());

        var mercado = mes.GetProperty("lancamentos").EnumerateArray().Single(l => l.GetProperty("descricao").GetString() == "Mercado");
        Assert.Equal("Compartilhado", mercado.GetProperty("categoria").GetString());
        Assert.Equal(0, mercado.GetProperty("itens").GetArrayLength());

        // Backup leva os itens e o percentual
        var backup = await client.GetFromJsonAsync<JsonElement>("/api/backup");
        var outubro = backup.GetProperty("data").GetProperty("monthlyData").GetProperty("2026-10");
        Assert.Equal(55, outubro.GetProperty("sharedPercent").GetDecimal());
        Assert.Contains(outubro.GetProperty("transactions").EnumerateArray(),
            t => t.GetProperty("category").GetString() == "extra" && t.GetProperty("items").GetArrayLength() == 2);
    }

    [Fact]
    public async Task Editar_pode_trocar_a_categoria_no_formato_do_front()
    {
        var client = await ClienteAutenticadoAsync();
        var criado = await (await client.PostAsJsonAsync("/api/meses/2026-10/lancamentos",
            new { categoria = "Pix", descricao = "Padaria", valor = 10, data = "2026-10-02" })).Content.ReadFromJsonAsync<JsonElement>();
        var id = criado.GetProperty("lancamentos")[0].GetProperty("id").GetString();

        // Sem "categoria" (front antigo ainda aberto), ela não muda
        var semCategoria = await client.PutAsJsonAsync($"/api/meses/2026-10/lancamentos/{id}", new { descricao = "Padaria", valor = 12, data = "2026-10-02" });
        var mes = await semCategoria.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pix", mes.GetProperty("lancamentos")[0].GetProperty("categoria").GetString());

        var resposta = await client.PutAsJsonAsync($"/api/meses/2026-10/lancamentos/{id}",
            new { descricao = "Padaria", valor = 12, data = "2026-10-02", categoria = "GastoExtra" });
        Assert.Equal(HttpStatusCode.OK, resposta.StatusCode);
        mes = await resposta.Content.ReadFromJsonAsync<JsonElement>();
        var lancamento = Assert.Single(mes.GetProperty("lancamentos").EnumerateArray());
        Assert.Equal("GastoExtra", lancamento.GetProperty("categoria").GetString());
        Assert.Equal(id, lancamento.GetProperty("id").GetString());
    }

    [Fact]
    public async Task Erros_vem_em_portugues_no_campo_detail()
    {
        var client = await ClienteAutenticadoAsync();

        var resposta = await client.PostAsJsonAsync("/api/meses/2026-10/lancamentos",
            new { categoria = "Pix", descricao = "Teste", valor = 10, data = "2026-11-01" });

        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
        var problema = await resposta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("A data precisa estar dentro do mês selecionado.", problema.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task Importa_e_exporta_backup()
    {
        var client = await ClienteAutenticadoAsync();
        var backup = new
        {
            app = "portal-de-gastos",
            version = 1,
            data = new
            {
                cards = new[] { new { id = "1", name = "Inter", limit = 3000, closingDay = 15 } },
                monthlyData = new Dictionary<string, object>
                {
                    ["2026-08"] = new
                    {
                        month = "2026-08", salary = 4000, carryOverBalance = 0, targetReserve = 400,
                        transactions = new[] { new { id = "x", description = "Aluguel", value = 1200, date = "2026-08-05T15:00:00.000Z", category = "fixed" } },
                    },
                },
            },
        };

        var importacao = await client.PostAsJsonAsync("/api/backup", backup);
        Assert.Equal(HttpStatusCode.OK, importacao.StatusCode);

        // Segunda importação sem confirmar substituição: 409
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/backup", backup)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/backup?substituir=true", backup)).StatusCode);

        var exportado = await client.GetFromJsonAsync<JsonElement>("/api/backup");
        var agosto = exportado.GetProperty("data").GetProperty("monthlyData").GetProperty("2026-08");
        Assert.Equal("fixed", agosto.GetProperty("transactions")[0].GetProperty("category").GetString());
        Assert.Single(exportado.GetProperty("data").GetProperty("cards").EnumerateArray());
    }
}
