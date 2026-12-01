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
public class AuthController(AuthService auth, IWebHostEnvironment ambiente) : ControllerBase
{
    /// <summary>
    /// Cria uma conta nova. Só quem já está logado pode criar (não é cadastro público) — a sessão de
    /// quem está criando não muda; a conta nova entra com login próprio depois, normalmente.
    /// </summary>
    [Authorize]
    [HttpPost("registrar")]
    public async Task<ActionResult<UsuarioDto>> Registrar(RegistrarRequest request, CancellationToken ct) =>
        Ok((await auth.RegistrarAsync(request, ct)).Usuario);

    [HttpPost("login")]
    public async Task<ActionResult<SessaoDto>> Login(LoginRequest request, CancellationToken ct) =>
        Ok(DefinirCookieEResponder(await auth.LoginAsync(request, ct)));

    [HttpPost("logout")]
    public IActionResult Logout()
    {
        Response.Cookies.Delete(CookieDeAutenticacao.Nome, new CookieOptions { Path = "/" });
        return NoContent();
    }

    [Authorize]
    [HttpGet("eu")]
    public async Task<ActionResult<UsuarioDto>> Eu(CancellationToken ct) =>
        Ok(await auth.ObterAsync(User.ObterUsuarioId(), ct));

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
        return new SessaoDto(resposta.ExpiraEm, resposta.Usuario);
    }
}
