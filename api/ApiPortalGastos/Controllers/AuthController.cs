using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace ApiPortalGastos.Controllers;

/// <summary>Cadastro, login e dados do usuário logado. O token de sessão fica num cookie httpOnly.</summary>
[ApiController]
[Route("api/auth")]
[EnableRateLimiting("auth")]
public class AuthController(
    AuthService auth, ChaveDeAcessoService chavesDeAcesso, UsuarioAdminService usuariosAdmin, AdministradoresConfig administradores, IWebHostEnvironment ambiente) : ControllerBase
{
    /// <summary>
    /// Cria uma conta nova. Só administradores criam (não é cadastro público) — a sessão de
    /// quem está criando não muda; a conta nova entra com login próprio depois, normalmente.
    /// </summary>
    [Authorize]
    [HttpPost("registrar")]
    public async Task<ActionResult<UsuarioAdminDto>> Registrar(RegistrarRequest request, CancellationToken ct) =>
        Ok(await usuariosAdmin.CriarAsync(User.ObterUsuarioId(), request, ct));

    [HttpPost("login")]
    public async Task<ActionResult<SessaoDto>> Login(LoginRequest request, CancellationToken ct) =>
        Ok(DefinirCookieEResponder(await auth.LoginAsync(request, ct)));

    /// <summary>Primeiro passo para entrar com a biometria: o pedido que o navegador repassa ao aparelho.</summary>
    [HttpPost("chave-de-acesso/opcoes")]
    public ActionResult<PedidoDeChaveDeAcessoDto> PrepararEntradaComChave() => Ok(chavesDeAcesso.PrepararEntrada());

    /// <summary>Segundo passo: confere a resposta assinada pelo aparelho e abre a sessão, como no login com senha.</summary>
    [HttpPost("chave-de-acesso")]
    [RequestSizeLimit(64 * 1024)]
    public async Task<ActionResult<SessaoDto>> EntrarComChave(EntrarComChaveDeAcessoRequest request, CancellationToken ct) =>
        Ok(DefinirCookieEResponder(await chavesDeAcesso.EntrarAsync(request, ct)));

    [HttpPost("logout")]
    public IActionResult Logout()
    {
        Response.Cookies.Delete(CookieDeAutenticacao.Nome, new CookieOptions { Path = "/" });
        return NoContent();
    }

    [Authorize]
    [HttpGet("eu")]
    public async Task<ActionResult<UsuarioDto>> Eu(CancellationToken ct) =>
        Ok(ComAdministrador(await auth.ObterAsync(User.ObterUsuarioId(), ct)));

    [Authorize]
    [HttpPatch("senha")]
    public async Task<IActionResult> AlterarSenha(AlterarSenhaRequest request, CancellationToken ct)
    {
        await auth.AlterarSenhaAsync(User.ObterUsuarioId(), request, ct);
        return NoContent();
    }

    private SessaoDto DefinirCookieEResponder(AuthResponse resposta)
    {
        Response.Cookies.Append(CookieDeAutenticacao.Nome, resposta.Token, CookieDeAutenticacao.Opcoes(ambiente, resposta.ExpiraEm));
        return new SessaoDto(resposta.ExpiraEm, ComAdministrador(resposta.Usuario));
    }

    // Só informa ao front se mostra o item Usuários; a permissão de verdade é conferida em cada rota de administração
    private UsuarioDto ComAdministrador(UsuarioDto usuario) =>
        usuario with { Administrador = administradores.EhAdministrador(usuario.Email, usuario.Administrador) };
}
