using System.Net;
using System.Net.Http.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.Tests;

public class UsuariosAdminTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private AuthService Auth() => new(_amb.NovoContexto(), new HasherFalso(), new GeradorDeTokenFalso());

    private UsuarioAdminService Servico(string? emailsAdmin = null) =>
        new(_amb.NovoContexto(), new HasherFalso(), new AdministradoresConfig(emailsAdmin), Auth());

    private async Task<Guid> CriarUsuarioAsync(string email, bool administrador = false) =>
        (await Auth().RegistrarAsync(new RegistrarRequest("Pessoa", email, "segredo1", administrador), _ct)).Usuario.Id;

    [Fact]
    public async Task Usuario_comum_nao_acessa_a_administracao()
    {
        var outro = await CriarUsuarioAsync("outro@exemplo.com");

        await Assert.ThrowsAsync<AcessoNegadoException>(() => Servico().ListarAsync(_amb.UsuarioId, _ct));
        await Assert.ThrowsAsync<AcessoNegadoException>(() => Servico().RedefinirSenhaAsync(_amb.UsuarioId, outro, _ct));
        await Assert.ThrowsAsync<AcessoNegadoException>(() => Servico().ExcluirAsync(_amb.UsuarioId, outro, _ct));
        await Assert.ThrowsAsync<AcessoNegadoException>(() =>
            Servico().CriarAsync(_amb.UsuarioId, new RegistrarRequest("Novo", "novo@exemplo.com", "segredo1"), _ct));
    }

    [Fact]
    public async Task Administrador_por_configuracao_lista_todos_e_marca_quem_e_admin()
    {
        await CriarUsuarioAsync("campo@exemplo.com", administrador: true);
        await CriarUsuarioAsync("comum@exemplo.com");

        var lista = await Servico("  TESTE@exemplo.com ; outro@x.com").ListarAsync(_amb.UsuarioId, _ct);

        Assert.Equal(3, lista.Count);
        Assert.True(lista.Single(u => u.Email == "teste@exemplo.com").Administrador); // pela configuração
        Assert.True(lista.Single(u => u.Email == "campo@exemplo.com").Administrador); // pelo campo
        Assert.False(lista.Single(u => u.Email == "comum@exemplo.com").Administrador);
    }

    [Fact]
    public async Task Administrador_cria_usuario_comum_ou_administrador()
    {
        var admin = await CriarUsuarioAsync("admin@exemplo.com", administrador: true);

        var comum = await Servico().CriarAsync(admin, new RegistrarRequest("Comum", "comum@exemplo.com", "segredo1"), _ct);
        var outroAdmin = await Servico().CriarAsync(admin, new RegistrarRequest("Chefe", "chefe@exemplo.com", "segredo1", true), _ct);

        Assert.False(comum.Administrador);
        Assert.True(outroAdmin.Administrador);
        // O recém-criado como comum não consegue criar ninguém
        await Assert.ThrowsAsync<AcessoNegadoException>(() =>
            Servico().CriarAsync(comum.Id, new RegistrarRequest("X", "x@exemplo.com", "segredo1", true), _ct));
    }

    [Fact]
    public async Task Redefinir_senha_gera_senha_nova_que_funciona_e_invalida_a_antiga()
    {
        var admin = await CriarUsuarioAsync("admin@exemplo.com", administrador: true);
        await CriarUsuarioAsync("alvo@exemplo.com");
        var alvo = (await Servico().ListarAsync(admin, _ct)).Single(u => u.Email == "alvo@exemplo.com");

        var temporaria = await Servico().RedefinirSenhaAsync(admin, alvo.Id, _ct);

        Assert.Equal(12, temporaria.Senha.Length);
        await Auth().LoginAsync(new LoginRequest("alvo@exemplo.com", temporaria.Senha), _ct);
        await Assert.ThrowsAsync<NaoAutorizadoException>(() => Auth().LoginAsync(new LoginRequest("alvo@exemplo.com", "segredo1"), _ct));
    }

    [Fact]
    public async Task Redefinir_senha_de_usuario_inexistente_da_nao_encontrado()
    {
        var admin = await CriarUsuarioAsync("admin@exemplo.com", administrador: true);

        await Assert.ThrowsAsync<NaoEncontradoException>(() => Servico().RedefinirSenhaAsync(admin, Guid.NewGuid(), _ct));
    }

    [Fact]
    public async Task Excluir_apaga_a_conta_e_todos_os_dados_dela_sem_tocar_nos_outros()
    {
        var admin = await CriarUsuarioAsync("admin@exemplo.com", administrador: true);
        var alvo = await CriarUsuarioAsync("alvo@exemplo.com");

        var meses = new MesService(_amb.NovoContexto());
        await meses.AtualizarAsync(alvo, "2026-10", new AtualizarMesRequest(5000, null), _ct);
        await new MesService(_amb.NovoContexto()).AdicionarLancamentoAsync(alvo, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Aluguel", 1000, new DateOnly(2026, 10, 10), null, null, null), _ct);
        await new MesService(_amb.NovoContexto()).AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(3000, null), _ct);

        await Servico().ExcluirAsync(admin, alvo, _ct);

        await using var db = _amb.NovoContexto();
        Assert.False(await db.Usuarios.AnyAsync(u => u.Id == alvo, _ct));
        Assert.False(await db.Meses.AnyAsync(m => m.UsuarioId == alvo, _ct));
        Assert.False(await db.Tags.AnyAsync(t => t.UsuarioId == alvo, _ct));
        Assert.False(await db.Lancamentos.AnyAsync(l => l.Descricao == "Aluguel", _ct));
        // Os outros usuários continuam intactos
        Assert.True(await db.Usuarios.AnyAsync(u => u.Id == _amb.UsuarioId, _ct));
        Assert.True(await db.Meses.AnyAsync(m => m.UsuarioId == _amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Nao_exclui_a_propria_conta_nem_outro_administrador()
    {
        var admin = await CriarUsuarioAsync("admin@exemplo.com", administrador: true);
        var outroAdmin = await CriarUsuarioAsync("outro-admin@exemplo.com", administrador: true);

        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().ExcluirAsync(admin, admin, _ct));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().ExcluirAsync(admin, outroAdmin, _ct));
        await Assert.ThrowsAsync<NaoEncontradoException>(() => Servico().ExcluirAsync(admin, Guid.NewGuid(), _ct));
    }
}

public class UsuariosAdminHttpTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<HttpClient> LogarAsync(string email, bool administrador)
    {
        using (var scope = factory.Services.CreateScope())
        {
            var auth = scope.ServiceProvider.GetRequiredService<AuthService>();
            await auth.RegistrarAsync(new RegistrarRequest("Pessoa", email, "123456", administrador), CancellationToken.None);
        }
        var client = factory.CreateClient();
        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha = "123456" })).EnsureSuccessStatusCode();
        return client;
    }

    [Fact]
    public async Task Sem_login_a_lista_de_usuarios_e_recusada()
    {
        var resposta = await factory.CreateClient().GetAsync("/api/usuarios");

        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
    }

    [Fact]
    public async Task Usuario_comum_recebe_403_e_nao_ve_a_tela()
    {
        var client = await LogarAsync($"{Guid.NewGuid():N}@exemplo.com", administrador: false);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/usuarios")).StatusCode);
        var eu = await client.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/auth/eu");
        Assert.False(eu.GetProperty("administrador").GetBoolean());
    }

    [Fact]
    public async Task Administrador_lista_sem_expor_hash_e_exclui_pela_api()
    {
        var client = await LogarAsync($"{Guid.NewGuid():N}@exemplo.com", administrador: true);
        var emailAlvo = $"{Guid.NewGuid():N}@exemplo.com";
        var criada = await client.PostAsJsonAsync("/api/auth/registrar", new { nome = "Alvo", email = emailAlvo, senha = "123456", administrador = false });
        criada.EnsureSuccessStatusCode();
        var alvo = await criada.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();

        var texto = await (await client.GetAsync("/api/usuarios")).Content.ReadAsStringAsync();
        Assert.Contains(emailAlvo, texto);
        Assert.DoesNotContain("senhaHash", texto, StringComparison.OrdinalIgnoreCase);

        var excluida = await client.DeleteAsync($"/api/usuarios/{alvo.GetProperty("id").GetGuid()}");
        Assert.Equal(HttpStatusCode.NoContent, excluida.StatusCode);
        Assert.DoesNotContain(emailAlvo, await client.GetStringAsync("/api/usuarios"));
    }
}
