using System.Formats.Cbor;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using ApiPortalGastos.Infra.Data.Contexto;
using ApiPortalGastos.Infra.Data.Seguranca;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace ApiPortalGastos.Tests;

/// <summary>Faz o papel do iPhone: cria a chave e assina de verdade, para os testes passarem pela conferência real.</summary>
internal sealed class AparelhoFalso
{
    private readonly ECDsa _chave = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private byte[] _dono = [];

    public byte[] Credencial { get; } = RandomNumberGenerator.GetBytes(20);
    public string Origem { get; set; } = "http://localhost:3000";
    public string Dominio { get; set; } = "localhost";
    /// <summary>false = respondeu sem conferir o rosto</summary>
    public bool ConfereBiometria { get; set; } = true;
    public uint Contador { get; set; }

    public JsonElement Criar(JsonElement opcoes)
    {
        _dono = DeBase64Url(opcoes.GetProperty("user").GetProperty("id").GetString()!);
        var p = _chave.ExportParameters(false).Q;
        var cose = new CborWriter(CborConformanceMode.Ctap2Canonical);
        cose.WriteStartMap(5);
        cose.WriteInt32(1); cose.WriteInt32(2);
        cose.WriteInt32(3); cose.WriteInt32(-7);
        cose.WriteInt32(-1); cose.WriteInt32(1);
        cose.WriteInt32(-2); cose.WriteByteString(p.X!);
        cose.WriteInt32(-3); cose.WriteByteString(p.Y!);
        cose.WriteEndMap();
        byte[] dados = [.. Cabecalho(0x40), .. new byte[16], 0, (byte)Credencial.Length, .. Credencial, .. cose.Encode()];

        var objeto = new CborWriter(CborConformanceMode.Ctap2Canonical);
        objeto.WriteStartMap(3);
        objeto.WriteTextString("fmt"); objeto.WriteTextString("none");
        objeto.WriteTextString("attStmt"); objeto.WriteStartMap(0); objeto.WriteEndMap();
        objeto.WriteTextString("authData"); objeto.WriteByteString(dados);
        objeto.WriteEndMap();
        return Resposta(new { attestationObject = Base64Url(objeto.Encode()), clientDataJSON = Base64Url(Cliente("webauthn.create", opcoes)) });
    }

    public JsonElement Entrar(JsonElement opcoes, Guid? outroDono = null)
    {
        var dados = Cabecalho(0);
        var cliente = Cliente("webauthn.get", opcoes);
        var assinatura = _chave.SignData([.. dados, .. SHA256.HashData(cliente)], HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        return Resposta(new
        {
            authenticatorData = Base64Url(dados),
            clientDataJSON = Base64Url(cliente),
            signature = Base64Url(assinatura),
            userHandle = Base64Url(outroDono?.ToByteArray() ?? _dono),
        });
    }

    private JsonElement Resposta(object resposta) => JsonSerializer.SerializeToElement(new
    {
        id = Base64Url(Credencial), rawId = Base64Url(Credencial), type = "public-key", response = resposta, clientExtensionResults = new { },
    });

    private byte[] Cabecalho(byte extra) =>
        [.. SHA256.HashData(Encoding.UTF8.GetBytes(Dominio)), (byte)(0x01 | (ConfereBiometria ? 0x04 : 0) | extra), 0, 0, 0, (byte)Contador];

    private byte[] Cliente(string tipo, JsonElement opcoes) => JsonSerializer.SerializeToUtf8Bytes(new
    {
        type = tipo, challenge = opcoes.GetProperty("challenge").GetString(), origin = Origem, crossOrigin = false,
    });

    public static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] DeBase64Url(string t)
    {
        t = t.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(t.PadRight(t.Length + (4 - t.Length % 4) % 4, '='));
    }
}

public class ChaveDeAcessoTests
{
    private const string Senha = "senha-certa";

    private sealed class Relogio : TimeProvider
    {
        public DateTimeOffset Agora { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Agora;
    }

    private readonly Ambiente _ambiente = new();
    private readonly Relogio _relogio = new();
    private readonly PedidosDeChaveDeAcesso _pedidos;
    private readonly VerificadorFido2 _verificador = new(
        new ChaveDeAcessoConfig("localhost", ["http://localhost:3000"]), NullLogger<VerificadorFido2>.Instance);

    public ChaveDeAcessoTests()
    {
        _pedidos = new PedidosDeChaveDeAcesso(_relogio);
        using var db = _ambiente.NovoContexto();
        db.Usuarios.Single().DefinirSenhaHash(new HasherFalso().Gerar(Senha));
        db.SaveChanges();
    }

    private ChaveDeAcessoService Servico()
    {
        var db = _ambiente.NovoContexto();
        return new ChaveDeAcessoService(db, _verificador, _pedidos, new HasherFalso(), new AuthService(db, new HasherFalso(), new GeradorDeTokenFalso()));
    }

    private async Task<ChaveDeAcessoDto> AtivarAsync(AparelhoFalso aparelho, Guid? usuarioId = null)
    {
        var id = usuarioId ?? _ambiente.UsuarioId;
        var pedido = await Servico().PrepararCriacaoAsync(id, null, acabouDeEntrar: true, default);
        return await Servico().CriarAsync(id, new CriarChaveDeAcessoRequest(pedido.Id, aparelho.Criar(pedido.Opcoes), " iPhone "), default);
    }

    private Task<AuthResponse> EntrarAsync(AparelhoFalso aparelho, Guid? outroDono = null)
    {
        var pedido = Servico().PrepararEntrada();
        return Servico().EntrarAsync(new EntrarComChaveDeAcessoRequest(pedido.Id, aparelho.Entrar(pedido.Opcoes, outroDono)), default);
    }

    [Fact]
    public async Task Ativa_o_aparelho_e_entra_sem_senha()
    {
        var aparelho = new AparelhoFalso();
        var criada = await AtivarAsync(aparelho);

        var sessao = await EntrarAsync(aparelho);

        Assert.Equal(_ambiente.UsuarioId, sessao.Usuario.Id);
        var listada = Assert.Single(await Servico().ListarAsync(_ambiente.UsuarioId, default));
        Assert.Equal((criada.Id, "iPhone", AparelhoFalso.Base64Url(aparelho.Credencial)), (listada.Id, listada.Aparelho, listada.Credencial));
        Assert.NotNull(listada.UltimoUsoEm);
    }

    [Fact]
    public async Task Pedido_exige_biometria_e_nao_revela_contas()
    {
        var criacao = (await Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, Senha, false, default)).Opcoes;
        Assert.Equal("localhost", criacao.GetProperty("rp").GetProperty("id").GetString());
        var selecao = criacao.GetProperty("authenticatorSelection");
        Assert.Equal("required", selecao.GetProperty("userVerification").GetString());
        Assert.Equal("required", selecao.GetProperty("residentKey").GetString());

        await AtivarAsync(new AparelhoFalso());
        var entrada = Servico().PrepararEntrada().Opcoes;
        Assert.Equal("required", entrada.GetProperty("userVerification").GetString());
        Assert.True(!entrada.TryGetProperty("allowCredentials", out var lista) || lista.GetArrayLength() == 0);
    }

    [Fact]
    public async Task Ativar_pede_a_senha_quando_nao_acabou_de_entrar()
    {
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, null, false, default));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, "errada", false, default));
        // Senha enviada é sempre conferida, mesmo logo depois de entrar
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, "errada", true, default));
        await Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, Senha, false, default);
    }

    [Fact]
    public async Task Resposta_ja_usada_nao_serve_de_novo()
    {
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);
        var pedido = Servico().PrepararEntrada();
        var request = new EntrarComChaveDeAcessoRequest(pedido.Id, aparelho.Entrar(pedido.Opcoes));
        await Servico().EntrarAsync(request, default);

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => Servico().EntrarAsync(request, default));
        // Nem com um pedido novo: a assinatura vale só para o desafio original
        await Assert.ThrowsAsync<NaoAutorizadoException>(() =>
            Servico().EntrarAsync(request with { Id = Servico().PrepararEntrada().Id }, default));
    }

    [Fact]
    public async Task Pedido_vencido_e_recusado()
    {
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);
        var pedido = Servico().PrepararEntrada();
        _relogio.Agora += PedidosDeChaveDeAcesso.Validade;

        await Assert.ThrowsAsync<NaoAutorizadoException>(() =>
            Servico().EntrarAsync(new EntrarComChaveDeAcessoRequest(pedido.Id, aparelho.Entrar(pedido.Opcoes)), default));
    }

    [Theory]
    [InlineData("origem")]
    [InlineData("dominio")]
    [InlineData("biometria")]
    [InlineData("dono")]
    [InlineData("outra-chave")]
    public async Task Entrada_adulterada_e_recusada(string caso)
    {
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);
        if (caso == "origem") aparelho.Origem = "https://site-falso.example";
        if (caso == "dominio") aparelho.Dominio = "site-falso.example";
        if (caso == "biometria") aparelho.ConfereBiometria = false;
        if (caso == "outra-chave") aparelho = new AparelhoFalso();

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => EntrarAsync(aparelho, caso == "dono" ? Guid.NewGuid() : null));
    }

    [Fact]
    public async Task Assinatura_de_outro_aparelho_e_recusada()
    {
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);
        var pedido = Servico().PrepararEntrada();
        var certa = aparelho.Entrar(pedido.Opcoes).GetRawText();
        var assinatura = JsonDocument.Parse(certa).RootElement.GetProperty("response").GetProperty("signature").GetString()!;
        var outra = new AparelhoFalso().Entrar(pedido.Opcoes).GetProperty("response").GetProperty("signature").GetString()!;
        var trocada = JsonDocument.Parse(certa.Replace(assinatura, outra)).RootElement;

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => Servico().EntrarAsync(new EntrarComChaveDeAcessoRequest(pedido.Id, trocada), default));
    }

    [Fact]
    public async Task Contador_que_volta_indica_copia_e_e_recusado()
    {
        var aparelho = new AparelhoFalso { Contador = 5 };
        await AtivarAsync(aparelho);
        aparelho.Contador = 6;
        await EntrarAsync(aparelho);
        aparelho.Contador = 3;

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => EntrarAsync(aparelho));
    }

    [Fact]
    public async Task Criacao_sem_biometria_ou_de_outro_site_e_recusada()
    {
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => AtivarAsync(new AparelhoFalso { ConfereBiometria = false }));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => AtivarAsync(new AparelhoFalso { Origem = "https://site-falso.example" }));
        Assert.Empty(await Servico().ListarAsync(_ambiente.UsuarioId, default));
    }

    [Fact]
    public async Task Pedido_de_uma_conta_nao_serve_para_outra()
    {
        var pedido = await Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, Senha, false, default);
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().CriarAsync(
            Guid.NewGuid(), new CriarChaveDeAcessoRequest(pedido.Id, new AparelhoFalso().Criar(pedido.Opcoes)), default));

        // E pedido de ativação não abre sessão
        var ativacao = await Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, Senha, false, default);
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);
        await Assert.ThrowsAsync<NaoAutorizadoException>(() =>
            Servico().EntrarAsync(new EntrarComChaveDeAcessoRequest(ativacao.Id, aparelho.Entrar(ativacao.Opcoes)), default));
    }

    [Fact]
    public async Task Aparelho_repetido_e_recusado_e_vai_na_lista_do_pedido()
    {
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);

        var pedido = await Servico().PrepararCriacaoAsync(_ambiente.UsuarioId, Senha, false, default);
        Assert.Equal(AparelhoFalso.Base64Url(aparelho.Credencial),
            Assert.Single(pedido.Opcoes.GetProperty("excludeCredentials").EnumerateArray()).GetProperty("id").GetString());
        await Assert.ThrowsAsync<ConflitoException>(() => AtivarAsync(aparelho));
    }

    [Fact]
    public async Task Remover_vale_na_hora_e_so_para_o_dono()
    {
        var aparelho = new AparelhoFalso();
        var chave = await AtivarAsync(aparelho);

        await Assert.ThrowsAsync<NaoEncontradoException>(() => Servico().RemoverAsync(Guid.NewGuid(), chave.Id, default));
        await Servico().RemoverAsync(_ambiente.UsuarioId, chave.Id, default);

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => EntrarAsync(aparelho));
    }

    [Fact]
    public async Task Ha_um_limite_de_aparelhos()
    {
        for (var i = 0; i < ChaveDeAcesso.MaximoPorUsuario; i++) await AtivarAsync(new AparelhoFalso());
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => AtivarAsync(new AparelhoFalso()));
    }

    [Fact]
    public async Task Senha_redefinida_pelo_administrador_remove_os_aparelhos()
    {
        var aparelho = new AparelhoFalso();
        await AtivarAsync(aparelho);
        await using var db = _ambiente.NovoContexto();
        var admin = new Usuario("Admin", "admin@exemplo.com", "hash", administrador: true);
        db.Usuarios.Add(admin);
        await db.SaveChangesAsync();

        var usuarios = new UsuarioAdminService(db, new HasherFalso(), new AdministradoresConfig(null), new AuthService(db, new HasherFalso(), new GeradorDeTokenFalso()));
        await usuarios.RedefinirSenhaAsync(admin.Id, _ambiente.UsuarioId, default);

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => EntrarAsync(aparelho));
    }

    [Fact]
    public void Pedidos_guardados_tem_teto()
    {
        var primeiro = _pedidos.Guardar("primeiro", null);
        _relogio.Agora += TimeSpan.FromSeconds(1);
        for (var i = 0; i < PedidosDeChaveDeAcesso.Maximo; i++) _pedidos.Guardar("outro", null);
        Assert.Null(_pedidos.Retirar(primeiro, null));
    }
}

/// <summary>O mesmo caminho por HTTP: rotas, cookie e o JSON que o front (src/lib/api.ts) espera.</summary>
public class ChaveDeAcessoHttpTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Ativa_logo_depois_de_entrar_e_abre_a_sessao_sem_senha()
    {
        var email = $"{Guid.NewGuid():N}@exemplo.com";
        using (var scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AuthService>().RegistrarAsync(new RegistrarRequest("Teste", email, "123456"), default);
        }
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/chaves-de-acesso")).StatusCode);
        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha = "123456" })).EnsureSuccessStatusCode();

        // Sem senha: a sessão acabou de ser aberta
        var aparelho = new AparelhoFalso();
        var pedido = await LerAsync(await client.PostAsJsonAsync("/api/chaves-de-acesso/opcoes", new { }));
        var criada = await LerAsync(await client.PostAsJsonAsync("/api/chaves-de-acesso", new
        {
            id = pedido.GetProperty("id").GetString(), resposta = aparelho.Criar(pedido.GetProperty("opcoes")), aparelho = "iPhone",
        }));
        Assert.Equal("iPhone", criada.GetProperty("aparelho").GetString());

        var novo = factory.CreateClient();
        var entrada = await LerAsync(await novo.PostAsync("/api/auth/chave-de-acesso/opcoes", null));
        var sessao = await LerAsync(await novo.PostAsJsonAsync("/api/auth/chave-de-acesso", new
        {
            id = entrada.GetProperty("id").GetString(), resposta = aparelho.Entrar(entrada.GetProperty("opcoes")),
        }));
        Assert.Equal(email, sessao.GetProperty("usuario").GetProperty("email").GetString());
        Assert.False(sessao.TryGetProperty("token", out _));

        var lista = await novo.GetFromJsonAsync<JsonElement>("/api/chaves-de-acesso");
        Assert.Equal(criada.GetProperty("credencial").GetString(), Assert.Single(lista.EnumerateArray()).GetProperty("credencial").GetString());

        Assert.Equal(HttpStatusCode.NoContent, (await novo.DeleteAsync($"/api/chaves-de-acesso/{criada.GetProperty("id").GetString()}")).StatusCode);
    }

    [Theory]
    [InlineData("{}", HttpStatusCode.BadRequest)]
    [InlineData("""{"id":"x"}""", HttpStatusCode.Unauthorized)]
    [InlineData("""{"id":"PEDIDO"}""", HttpStatusCode.Unauthorized)]
    [InlineData("""{"id":"PEDIDO","resposta":"texto"}""", HttpStatusCode.Unauthorized)]
    [InlineData("""{"id":"PEDIDO","resposta":{"id":"%%%","rawId":"%%%","type":"public-key","response":{}}}""", HttpStatusCode.Unauthorized)]
    public async Task Entrada_malformada_e_recusada_sem_erro_interno(string corpo, HttpStatusCode esperado)
    {
        // Fábrica própria: o limite de tentativas é por IP e os casos somariam com os outros testes
        await using var propria = new ApiFactory();
        var client = propria.CreateClient();
        var pedido = await LerAsync(await client.PostAsync("/api/auth/chave-de-acesso/opcoes", null));
        var resposta = await client.PostAsync("/api/auth/chave-de-acesso",
            new StringContent(corpo.Replace("PEDIDO", pedido.GetProperty("id").GetString()), Encoding.UTF8, "application/json"));
        Assert.Equal(esperado, resposta.StatusCode);
    }

    private static async Task<JsonElement> LerAsync(HttpResponseMessage resposta)
    {
        Assert.True(resposta.IsSuccessStatusCode, await resposta.Content.ReadAsStringAsync());
        return await resposta.Content.ReadFromJsonAsync<JsonElement>();
    }
}
