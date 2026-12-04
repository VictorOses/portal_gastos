using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.Tests;

public class FaturaServiceTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private async Task<Guid> CartaoAsync() =>
        (await new CartaoService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new CartaoRequest("Roxinho", 5000, 1), _ct)).Id;

    private Task LancarAsync(string mes, string descricao, decimal valor, DateOnly data, Guid cartao, int? parcela = null, int? total = null) =>
        new MesService(_amb.NovoContexto()).AdicionarLancamentoAsync(_amb.UsuarioId, mes,
            new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, descricao, valor, data, cartao, parcela, total), _ct);

    private Task<AnaliseFaturaDto> AnalisarAsync(Guid cartao, string mes, string conteudo, decimal? total = null) =>
        new FaturaService(_amb.NovoContexto(), new ApiPortalGastos.Infra.Data.Arquivos.ExtratorDePdfPig()).AnalisarAsync(_amb.UsuarioId, new AnalisarFaturaRequest(cartao, mes, conteudo, total), _ct);

    private static string Nubank(params string[] linhas) => string.Join("\n", ["date,title,amount", .. linhas]);

    [Fact]
    public async Task Compara_com_o_mes_e_calcula_o_resumo()
    {
        var cartao = await CartaoAsync();
        await new MesService(_amb.NovoContexto()).AtualizarAsync(_amb.UsuarioId, "2026-11", new AtualizarMesRequest(1000, null), _ct);
        await LancarAsync("2026-11", "Padaria", 12, new DateOnly(2026, 11, 3), cartao);

        var r = await AnalisarAsync(cartao, "2026-11", Nubank(
            "2026-11-03,Padaria Central,12.00",
            "2026-11-05,Mercado,80.00",
            "2026-11-09,Pagamento recebido,-500.00"), total: 92);

        Assert.Equal("Nubank", r.Banco);
        Assert.Equal([SituacaoConciliacao.Encontrada, SituacaoConciliacao.Pendente], r.Compras.Select(c => c.Situacao));
        Assert.Equal((12m, 80m, 92m, 0m), (r.Resumo.Encontrado, r.Resumo.Pendente, r.Resumo.TotalLiquido, r.Resumo.Diferenca!.Value));
        Assert.Equal(1, r.Resumo.PagamentosIgnorados);
        Assert.Equal((988m, 908m), (r.Resumo.SaldoDoMes, r.Resumo.SaldoComPendentes));
    }

    [Fact]
    public async Task Encontra_parcela_de_mes_ainda_nao_salvo_e_nao_grava_nada()
    {
        var cartao = await CartaoAsync();
        await LancarAsync("2026-10", "Loja", 45, new DateOnly(2026, 10, 5), cartao, parcela: 1, total: 3);

        var r = await AnalisarAsync(cartao, "2026-11", Nubank("2026-11-01,Loja - Parcela 2/3,45.00"));

        Assert.Equal(SituacaoConciliacao.Encontrada, Assert.Single(r.Compras).Situacao);
        Assert.Null(r.Resumo.Diferenca);
        Assert.Equal(1, await _amb.NovoContexto().Meses.CountAsync(_ct)); // só outubro continua salvo
    }

    [Fact]
    public async Task Cartao_de_outro_usuario_nao_e_encontrado()
    {
        Guid alheio;
        await using (var db = _amb.NovoContexto())
        {
            var outro = new Usuario("Outro", "outro@exemplo.com", "hash");
            var cartao = new Cartao(outro.Id, "Alheio", 100, 1);
            db.Usuarios.Add(outro);
            db.Cartoes.Add(cartao);
            await db.SaveChangesAsync(_ct);
            alheio = cartao.Id;
        }

        await Assert.ThrowsAsync<NaoEncontradoException>(() => AnalisarAsync(alheio, "2026-11", Nubank()));
    }

    [Fact]
    public async Task Arquivo_de_formato_desconhecido_e_recusado()
    {
        var cartao = await CartaoAsync();

        var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() => AnalisarAsync(cartao, "2026-11", "qualquer;coisa\n1;2"));

        Assert.Contains("não reconhecido", ex.Message);
    }
}

/// <summary>Contrato HTTP de POST /api/faturas/analisar.</summary>
public class FaturaHttpTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Sem_autenticacao_devolve_401()
    {
        var resposta = await factory.CreateClient().PostAsJsonAsync("/api/faturas/analisar",
            new { cartaoId = Guid.NewGuid(), competencia = "2026-11", conteudo = "date,title,amount" });

        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
    }

    [Fact]
    public async Task Analisa_fatura_do_C6_e_devolve_enums_como_texto()
    {
        var client = factory.CreateClient();
        var email = $"{Guid.NewGuid():N}@exemplo.com";
        using (var scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AuthService>()
                .RegistrarAsync(new RegistrarRequest("Teste", email, "segredo1"), CancellationToken.None);
        }
        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha = "segredo1" })).EnsureSuccessStatusCode();
        var cartao = await (await client.PostAsJsonAsync("/api/cartoes", new { nome = "C6", limite = 1000, diaFechamento = 1 }))
            .Content.ReadFromJsonAsync<JsonElement>();

        var conteudo = "Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\r\n"
            + "23/10/2026;PESSOA TESTE;0;-;SERVICO ONLINE;Única;0;0;100.00\r\n"
            + "24/10/2026;PESSOA TESTE;0;-;SERVICO ONLINE;Única;0;0;-100.00\r\n"
            + "25/10/2026;PESSOA TESTE;0;-;Loja;Única;0;0;10.00\r\n";
        var resposta = await client.PostAsJsonAsync("/api/faturas/analisar",
            new { cartaoId = cartao.GetProperty("id").GetGuid(), competencia = "2026-11", conteudo });

        Assert.Equal(HttpStatusCode.OK, resposta.StatusCode);
        var corpo = await resposta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("C6", corpo.GetProperty("banco").GetString());
        Assert.Equal("Pendente", corpo.GetProperty("compras")[0].GetProperty("situacao").GetString());
        Assert.Equal("Anulacao", corpo.GetProperty("estornos")[0].GetProperty("tipo").GetString());
        Assert.Equal(10m, corpo.GetProperty("resumo").GetProperty("totalLiquido").GetDecimal());
        Assert.DoesNotContain("PESSOA TESTE", corpo.GetRawText());
    }
}
