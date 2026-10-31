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
    [HttpPost("registrar")]
    public async Task<ActionResult<SessaoDto>> Registrar(RegistrarRequest request, CancellationToken ct) =>
        Ok(DefinirCookieEResponder(await auth.RegistrarAsync(request, ct)));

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

    private SessaoDto DefinirCookieEResponder(AuthResponse resposta)
    {
        Response.Cookies.Append(CookieDeAutenticacao.Nome, resposta.Token, CookieDeAutenticacao.Opcoes(ambiente, resposta.ExpiraEm));
        return new SessaoDto(resposta.ExpiraEm, resposta.Usuario);
    }
}
