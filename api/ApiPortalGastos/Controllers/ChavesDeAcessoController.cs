using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace ApiPortalGastos.Controllers;

/// <summary>Aparelhos que entram com a biometria (chaves de acesso). Entrar com elas fica em /api/auth/chave-de-acesso.</summary>
[ApiController]
[Authorize]
[Route("api/chaves-de-acesso")]
public class ChavesDeAcessoController(ChaveDeAcessoService chaves) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ChaveDeAcessoDto>>> Listar(CancellationToken ct) =>
        Ok(await chaves.ListarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Primeiro passo para ativar: confere a senha (dispensada logo depois de entrar) e devolve o pedido para o aparelho.</summary>
    [HttpPost("opcoes")]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<PedidoDeChaveDeAcessoDto>> Preparar(PrepararChaveDeAcessoRequest request, CancellationToken ct) =>
        Ok(await chaves.PrepararCriacaoAsync(User.ObterUsuarioId(), request.Senha, User.AcabouDeEntrar(), ct));

    /// <summary>Segundo passo: confere a resposta do aparelho e guarda a chave pública.</summary>
    [HttpPost]
    [RequestSizeLimit(64 * 1024)]
    public async Task<ActionResult<ChaveDeAcessoDto>> Criar(CriarChaveDeAcessoRequest request, CancellationToken ct) =>
        Ok(await chaves.CriarAsync(User.ObterUsuarioId(), request, ct));

    /// <summary>Remove o aparelho: nele, volta a valer só a senha.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Remover(Guid id, CancellationToken ct)
    {
        await chaves.RemoverAsync(User.ObterUsuarioId(), id, ct);
        return NoContent();
    }
}
