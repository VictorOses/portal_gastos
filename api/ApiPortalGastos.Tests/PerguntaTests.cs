using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using ApiPortalGastos.Infra.Data.Ia;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace ApiPortalGastos.Tests;

/// <summary>Faz o papel da IA: devolve a leitura combinada e guarda o que teria sido enviado.</summary>
public sealed class InterpretadorFalso : IInterpretadorDePergunta
{
    public bool Disponivel { get; set; } = true;
    public LeituraDaPergunta Leitura { get; set; } = new(true, ModoDaPergunta.Total, "uber", De: "2026-01", Ate: "2026-12", AnoDefinido: true);
    public IReadOnlyList<string> TagsRecebidas { get; private set; } = [];

    public Task<LeituraDaPergunta> LerAsync(string pergunta, DateOnly hoje, IReadOnlyList<string> tags, CancellationToken ct)
    {
        TagsRecebidas = tags;
        return Task.FromResult(Leitura);
    }
}

/// <summary>Como a leitura da IA vira filtros, sozinha ou continuando a pergunta anterior.</summary>
public class FiltrosDaPerguntaTests
{
    private static readonly DateOnly Hoje = new(2026, 12, 22);
    private static readonly FiltrosDaPerguntaDto Uber2025 = new(ModoDaPergunta.Total, "2025-01", "2025-12", "uber");

    private static FiltrosDaPerguntaDto Juntar(LeituraDaPergunta leitura, FiltrosDaPerguntaDto? anterior = null, DateOnly? hoje = null, Guid? cartao = null) =>
        PerguntaService.Juntar(leitura, cartao, anterior, hoje ?? Hoje);

    [Fact]
    public void Sem_periodo_vale_o_ano_atual_ate_agora()
    {
        var f = Juntar(new(true, Termo: "uber"), hoje: new DateOnly(2026, 5, 3));

        Assert.Equal(new FiltrosDaPerguntaDto(ModoDaPergunta.Total, "2026-01", "2026-05", "uber", PeriodoPadrao: true), f);
    }

    [Fact]
    public void Periodo_invertido_e_corrigido()
    {
        var f = Juntar(new(true, Termo: "uber", De: "2026-06", Ate: "2026-02"));

        Assert.Equal(("2026-02", "2026-06"), (f.De, f.Ate));
    }

    [Fact]
    public void Continuacao_com_periodo_mantem_o_assunto_e_o_ano_da_conversa()
    {
        var f = Juntar(new(true, De: "2026-07", Ate: "2026-12", Continuacao: true), Uber2025);

        Assert.Equal(("2025-07", "2025-12", "uber", true), (f.De, f.Ate, f.Termo, f.Continuacao));
    }

    [Fact]
    public void Continuacao_com_o_ano_definido_nao_muda_o_ano()
    {
        var f = Juntar(new(true, De: "2026-12", Ate: "2026-12", AnoDefinido: true, Continuacao: true), Uber2025);

        Assert.Equal(("2026-12", "2026-12"), (f.De, f.Ate));
    }

    [Fact]
    public void Continuacao_nao_vai_para_um_mes_que_ainda_nao_chegou()
    {
        var esteAno = new FiltrosDaPerguntaDto(ModoDaPergunta.Total, "2026-01", "2026-01", "uber");

        var f = Juntar(new(true, De: "2025-11", Ate: "2025-11", Continuacao: true), esteAno, new DateOnly(2026, 1, 10));

        Assert.Equal(("2025-11", "2025-11"), (f.De, f.Ate));
    }

    [Fact]
    public void Continuacao_com_outro_assunto_mantem_periodo_e_modo()
    {
        var anterior = Uber2025 with { Modo = ModoDaPergunta.MesMaisAlto, CartaoId = Guid.NewGuid() };

        var f = Juntar(new(true, Termo: "mercado", Continuacao: true), anterior);

        Assert.Equal((ModoDaPergunta.MesMaisAlto, "2025-01", "2025-12", "mercado", (Guid?)null), (f.Modo, f.De, f.Ate, f.Termo, f.CartaoId));
    }

    [Fact]
    public void Sem_ser_continuacao_a_pergunta_anterior_e_ignorada()
    {
        var f = Juntar(new(true), Uber2025);

        Assert.Equal(("", "2026-01", "2026-12", false), (f.Termo, f.De, f.Ate, f.Continuacao));
    }

    [Fact]
    public void Semestres_valem_o_ano_inteiro_e_um_semestre_so_volta_ao_total()
    {
        var comparacao = Juntar(new(true, ModoDaPergunta.Semestres, "saúde"), hoje: new DateOnly(2026, 3, 1));
        Assert.Equal((ModoDaPergunta.Semestres, "2026-01", "2026-12"), (comparacao.Modo, comparacao.De, comparacao.Ate));

        var so = Juntar(new(true, De: "2026-07", Ate: "2026-12", Continuacao: true), comparacao);
        Assert.Equal((ModoDaPergunta.Total, "2026-07", "2026-12", "saúde"), (so.Modo, so.De, so.Ate, so.Termo));
    }

    [Fact]
    public void Um_mes_so_nao_tem_mes_mais_alto()
    {
        var f = Juntar(new(true, De: "2026-03", Ate: "2026-03", Continuacao: true), Uber2025 with { Modo = ModoDaPergunta.MesMaisAlto });

        Assert.Equal(ModoDaPergunta.Total, f.Modo);
    }

    [Fact]
    public void Periodo_anterior_invalido_vindo_do_navegador_e_recusado() =>
        Assert.Throws<RegraDeNegocioException>(() => Juntar(new(true, Continuacao: true), Uber2025 with { De = "x" }));
}

public class PerguntaServiceTests
{
    private readonly Ambiente _amb = new();
    private readonly InterpretadorFalso _ia = new();
    private MedidorDePerguntas _medidor = new(new GeminiConfig(null), TimeProvider.System);
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Meses() => new(_amb.NovoContexto());
    private CartaoService Cartoes() => new(_amb.NovoContexto());

    private Task<PerguntaRespostaDto> Perguntar(string pergunta = "Quanto gastei?", FiltrosDaPerguntaDto? anterior = null, Guid? usuarioId = null)
    {
        var db = _amb.NovoContexto();
        return new PerguntaService(db, new BuscaService(db), _ia, _medidor).PerguntarAsync(usuarioId ?? _amb.UsuarioId, new PerguntaRequest(pergunta, anterior), _ct);
    }

    private Task Lancar(CategoriaLancamento categoria, string descricao, decimal valor, string data, Guid? cartaoId = null,
        IReadOnlyList<ItemLancamentoRequest>? itens = null) =>
        Meses().AdicionarLancamentoAsync(_amb.UsuarioId, data[..7],
            new NovoLancamentoRequest(categoria, descricao, valor, DateOnly.Parse(data), cartaoId, null, null, itens, false, null), _ct);

    [Fact]
    public async Task Soma_com_os_lancamentos_do_usuario()
    {
        await Lancar(CategoriaLancamento.Pix, "Uber", 30, "2026-02-03");
        await Lancar(CategoriaLancamento.Pix, "Padaria", 12, "2026-02-04");

        var r = await Perguntar();

        Assert.True(r.Entendida);
        Assert.Equal(30, r.Resultado!.Total);
        Assert.Equal(12, r.Resultado.PorMes.Count);
    }

    [Fact]
    public async Task Cota_do_dia_acabou_nao_chama_a_IA()
    {
        _medidor = new(new GeminiConfig(null, limiteDiario: 1), TimeProvider.System);
        await Perguntar();
        _ia.Leitura = null!; // se a IA fosse chamada, daria outro erro

        var erro = await Assert.ThrowsAsync<ServicoIndisponivelException>(() => Perguntar());

        Assert.Contains("acabaram", erro.Message);
        Assert.Equal(new UsoDePerguntasDto(1, 1), _medidor.Uso());
    }

    [Fact]
    public async Task Fora_do_assunto_nao_procura_nada()
    {
        _ia.Leitura = new LeituraDaPergunta(false);

        Assert.Equal(new PerguntaRespostaDto(false), await Perguntar("Vou ficar rico?"));
    }

    [Fact]
    public async Task Sem_assunto_soma_todos_os_gastos_e_filtra_por_categoria()
    {
        await Lancar(CategoriaLancamento.Pix, "Uber", 30, "2026-02-03");
        await Lancar(CategoriaLancamento.GastoExtra, "Padaria", 12, "2026-02-04");
        await Lancar(CategoriaLancamento.Receita, "Freela", 500, "2026-02-05");
        _ia.Leitura = new(true, De: "2026-02", Ate: "2026-02", AnoDefinido: true);

        Assert.Equal(42, (await Perguntar()).Resultado!.Total);

        _ia.Leitura = _ia.Leitura with { Categoria = CategoriaLancamento.Pix };
        Assert.Equal(30, (await Perguntar()).Resultado!.Total);
    }

    [Fact]
    public async Task Cartao_e_reconhecido_pelo_nome_e_conta_so_a_parte_dele()
    {
        var nubank = await Cartoes().CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank Ultravioleta", 1000, 5), _ct);
        var inter = await Cartoes().CriarAsync(_amb.UsuarioId, new CartaoRequest("Inter", 1000, 5), _ct);
        await Lancar(CategoriaLancamento.GastoExtra, "Compras", 0, "2026-02-05", nubank.Id,
        [
            new ItemLancamentoRequest("Arroz", 20, DateOnly.Parse("2026-02-05")),
            new ItemLancamentoRequest("Sabão", 7, DateOnly.Parse("2026-02-05"), CartaoId: inter.Id),
        ]);
        _ia.Leitura = new(true, Cartao: "nubank", De: "2026-02", Ate: "2026-02", AnoDefinido: true);

        var r = await Perguntar();

        Assert.Equal(nubank.Id, r.Filtros!.CartaoId);
        Assert.Equal(20, r.Resultado!.Total);
        Assert.Equal(20, r.Resultado.PorMes.Single().Total);
    }

    [Fact]
    public async Task Nome_que_nao_e_cartao_vira_palavra_da_busca()
    {
        _ia.Leitura = _ia.Leitura with { Termo = "", Cartao = "Havan" };

        var r = await Perguntar();

        Assert.Equal(("Havan", (Guid?)null), (r.Filtros!.Termo, r.Filtros.CartaoId));
    }

    [Fact]
    public async Task Pergunta_que_comeca_com_E_continua_a_conversa_mesmo_sem_a_IA_marcar()
    {
        _ia.Leitura = new(true, Termo: "mercado");
        var anterior = new FiltrosDaPerguntaDto(ModoDaPergunta.Total, "2025-03", "2025-04", "uber");

        var r = await Perguntar("E com mercado?", anterior);

        Assert.Equal(("mercado", "2025-03", "2025-04"), (r.Filtros!.Termo, r.Filtros.De, r.Filtros.Ate));
    }

    [Fact]
    public async Task So_usa_tags_cartoes_e_lancamentos_do_proprio_usuario()
    {
        Guid outroId;
        await using (var db = _amb.NovoContexto())
        {
            var outro = new Usuario("Outra pessoa", "outra@exemplo.com", "hash");
            db.Usuarios.Add(outro);
            await db.SaveChangesAsync(_ct);
            outroId = outro.Id;
        }
        await Lancar(CategoriaLancamento.Pix, "Uber", 30, "2026-02-03");
        await Cartoes().CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), _ct);
        await new TagService(_amb.NovoContexto()).CriarAsync(_amb.UsuarioId, new TagRequest("Segredo"), _ct);
        _ia.Leitura = _ia.Leitura with { Cartao = "Nubank" };

        var r = await Perguntar(usuarioId: outroId);

        Assert.Null(r.Filtros!.CartaoId);
        Assert.Equal(0, r.Resultado!.Quantidade);
        Assert.DoesNotContain("Segredo", _ia.TagsRecebidas);
    }
}

public class MedidorDePerguntasTests
{
    private sealed class RelogioFalso : TimeProvider
    {
        public DateTimeOffset Agora { get; set; }
        public override DateTimeOffset GetUtcNow() => Agora;
    }

    [Theory]
    [InlineData("2026-12-22T07:59:00Z", "2026-12-22T08:01:00Z")] // inverno na Califórnia: 5h em Brasília
    [InlineData("2026-07-10T06:59:00Z", "2026-07-10T07:01:00Z")] // verão: 4h em Brasília
    public void Zera_a_meia_noite_da_California(string antes, string depois)
    {
        var relogio = new RelogioFalso { Agora = DateTimeOffset.Parse(antes) };
        var medidor = new MedidorDePerguntas(new GeminiConfig(null, limiteDiario: 1), relogio);
        Assert.True(medidor.TentarUsar());
        Assert.False(medidor.TentarUsar());

        relogio.Agora = DateTimeOffset.Parse(depois);

        Assert.Equal(0, medidor.Uso().Usadas);
        Assert.True(medidor.TentarUsar());
    }

    [Fact]
    public void Limite_padrao_vale_sem_configuracao_ou_com_numero_invalido()
    {
        Assert.Equal(500, new GeminiConfig("x").LimiteDiario);
        Assert.Equal(500, new GeminiConfig("x", limiteDiario: 0).LimiteDiario);
    }
}

/// <summary>Conversa com o Gemini sem rede: confere o que é enviado e como cada resposta é tratada.</summary>
public class InterpretadorGeminiTests
{
    private const string ChaveFicticia = "chave-ficticia";
    private static readonly DateOnly Hoje = new(2026, 12, 22);

    private sealed class RedeFalsa(params Func<HttpResponseMessage>[] respostas) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Requisicao, string Corpo)> Enviadas { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Enviadas.Add((request, await request.Content!.ReadAsStringAsync(ct)));
            return respostas[Math.Min(Enviadas.Count, respostas.Length) - 1]();
        }
    }

    private static HttpResponseMessage Json(string corpo, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(corpo, Encoding.UTF8, "application/json") };

    private static HttpResponseMessage Resposta(object leitura, string status = "completed") => Json(JsonSerializer.Serialize(new
    {
        status,
        steps = new object[]
        {
            new { type = "thought" },
            new { type = "model_output", content = new[] { new { type = "text", text = JsonSerializer.Serialize(leitura) } } },
        },
    }));

    private static readonly object Uber = new
    {
        entendida = true, modo = "mes_mais_alto", termo = "uber", categoria = "pix", cartao = "", de = "2026-01", ate = "2026-12",
        ano_definido = true, continuacao = false,
    };

    private static InterpretadorGemini Gemini(HttpMessageHandler rede, string? chave = ChaveFicticia) =>
        new(new GeminiConfig(chave), new HttpClient(rede), NullLogger<InterpretadorGemini>.Instance);

    private static Task<LeituraDaPergunta> Ler(RedeFalsa rede) =>
        Gemini(rede).LerAsync("Quanto gastei com \"uber\"?", Hoje, ["Saúde"], CancellationToken.None);

    [Fact]
    public async Task Le_os_filtros_da_resposta()
    {
        Assert.Equal(
            new LeituraDaPergunta(true, ModoDaPergunta.MesMaisAlto, "uber", CategoriaLancamento.Pix, "", "2026-01", "2026-12", true, false),
            await Ler(new RedeFalsa(() => Resposta(Uber))));
    }

    [Fact]
    public async Task Envia_so_pergunta_data_e_tags_sem_guardar_e_com_a_chave_no_cabecalho()
    {
        var rede = new RedeFalsa(() => Resposta(Uber));
        await Ler(rede);

        var (requisicao, corpo) = Assert.Single(rede.Enviadas);
        Assert.Equal(ChaveFicticia, requisicao.Headers.GetValues("x-goog-api-key").Single());
        Assert.DoesNotContain(ChaveFicticia, requisicao.RequestUri!.ToString() + corpo);
        var json = JsonDocument.Parse(corpo).RootElement;
        Assert.False(json.GetProperty("store").GetBoolean());
        Assert.Equal("gemini-3.5-flash-lite", json.GetProperty("model").GetString());
        Assert.Equal(["Hoje: 2026-12-22 (dezembro de 2026)", "Tags da pessoa: [\"Saúde\"]", "Pergunta: \"Quanto gastei com \\\"uber\\\"?\""],
            json.GetProperty("input").GetString()!.ReplaceLineEndings("\n").Split('\n'));
    }

    [Fact]
    public async Task Periodo_fora_do_formato_vale_como_nao_dito()
    {
        var r = await Ler(new RedeFalsa(() => Resposta(new { entendida = true, modo = "nao_disse", termo = "uber", de = "março", ate = "2026-13" })));

        Assert.Equal(new LeituraDaPergunta(true, Termo: "uber"), r);
    }

    [Fact]
    public async Task Limite_gratuito_tem_mensagem_propria_e_nao_repete()
    {
        var rede = new RedeFalsa(() => Json("[{\"error\":{\"code\":429}}]", HttpStatusCode.TooManyRequests));

        var erro = await Assert.ThrowsAsync<ServicoIndisponivelException>(() => Ler(rede));

        Assert.Contains("limite gratuito", erro.Message);
        Assert.Single(rede.Enviadas);
    }

    [Fact]
    public async Task Erro_passageiro_e_repetido_uma_vez()
    {
        var rede = new RedeFalsa(() => Json("{}", HttpStatusCode.ServiceUnavailable), () => Resposta(Uber));

        Assert.Equal("uber", (await Ler(rede)).Termo);
        Assert.Equal(2, rede.Enviadas.Count);
    }

    public static TheoryData<string> RespostasQuebradas => new()
    {
        "{}", "[]", "null", "não é json", "{\"status\":\"completed\"}", "{\"status\":\"incomplete\",\"steps\":[]}",
        "{\"status\":\"completed\",\"steps\":[{\"type\":\"model_output\"}]}",
        "{\"status\":\"completed\",\"steps\":[{\"type\":\"model_output\",\"content\":[{\"type\":\"text\",\"text\":\"{\\\"entendida\\\":\\\"sim\\\"}\"}]}]}",
    };

    [Theory]
    [MemberData(nameof(RespostasQuebradas))]
    public async Task Resposta_quebrada_vira_mensagem_amigavel(string corpo) =>
        await Assert.ThrowsAsync<ServicoIndisponivelException>(() => Ler(new RedeFalsa(() => Json(corpo))));

    [Fact]
    public async Task Sem_rede_vira_mensagem_amigavel() =>
        await Assert.ThrowsAsync<ServicoIndisponivelException>(() => Ler(new RedeFalsa(() => throw new HttpRequestException("sem rede"))));

    [Fact]
    public async Task Sem_chave_fica_indisponivel_e_nao_chama_a_rede()
    {
        var rede = new RedeFalsa(() => Resposta(Uber));
        var gemini = Gemini(rede, " ");

        Assert.False(gemini.Disponivel);
        await Assert.ThrowsAsync<ServicoIndisponivelException>(() => gemini.LerAsync("oi", Hoje, [], CancellationToken.None));
        Assert.Empty(rede.Enviadas);
    }
}

/// <summary>Contrato JSON de /api/perguntas usado por web/src/lib/api.ts. Instância própria por causa do limite de chamadas.</summary>
public class PerguntaHttpTests
{
    private static async Task<HttpClient> EntrarAsync(ApiFactory factory)
    {
        const string senha = "12345678";
        var email = $"{Guid.NewGuid():N}@exemplo.com";
        using (var scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AuthService>().RegistrarAsync(new RegistrarRequest("Teste", email, senha), CancellationToken.None);
        }
        var client = factory.CreateClient();
        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha })).EnsureSuccessStatusCode();
        return client;
    }

    [Fact]
    public async Task Responde_com_filtros_e_resultado_e_aceita_a_pergunta_anterior()
    {
        using var factory = new ApiFactory();
        var client = await EntrarAsync(factory);

        Assert.True((await client.GetFromJsonAsync<JsonElement>("/api/perguntas")).GetProperty("disponivel").GetBoolean());

        var resposta = await client.PostAsJsonAsync("/api/perguntas", new
        {
            pergunta = "E com uber?",
            anterior = new { modo = "MesMaisAlto", de = "2026-01", ate = "2026-12", termo = "mercado", categoria = "Pix" },
        });

        resposta.EnsureSuccessStatusCode();
        var json = await resposta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(json.GetProperty("entendida").GetBoolean());
        var filtros = json.GetProperty("filtros");
        Assert.Equal("Total", filtros.GetProperty("modo").GetString());
        Assert.Equal("uber", filtros.GetProperty("termo").GetString());
        Assert.False(filtros.GetProperty("periodoPadrao").GetBoolean());
        Assert.Equal(12, json.GetProperty("resultado").GetProperty("porMes").GetArrayLength());

        var uso = (await client.GetFromJsonAsync<JsonElement>("/api/perguntas")).GetProperty("uso");
        Assert.Equal((1, 500), (uso.GetProperty("usadas").GetInt32(), uso.GetProperty("limite").GetInt32()));
    }

    [Fact]
    public async Task Exige_login_e_texto()
    {
        using var factory = new ApiFactory();
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().PostAsJsonAsync("/api/perguntas", new { pergunta = "oi" })).StatusCode);

        var client = await EntrarAsync(factory);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/perguntas", new { pergunta = " " })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/perguntas", new { pergunta = new string('a', 201) })).StatusCode);
    }

    [Fact]
    public async Task Limite_por_minuto_e_de_cada_usuario()
    {
        using var factory = new ApiFactory();
        var primeiro = await EntrarAsync(factory);
        var segundo = await EntrarAsync(factory);

        HttpStatusCode ultima = default;
        for (var i = 0; i < 11; i++) ultima = (await primeiro.PostAsJsonAsync("/api/perguntas", new { pergunta = "uber" })).StatusCode;

        Assert.Equal(HttpStatusCode.TooManyRequests, ultima);
        Assert.Equal(HttpStatusCode.OK, (await segundo.PostAsJsonAsync("/api/perguntas", new { pergunta = "uber" })).StatusCode);
    }
}
