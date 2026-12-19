using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Inscrições de notificação Web Push do navegador/PWA do usuário (ex.: aviso de compra detectada).</summary>
[ApiController]
[Authorize]
[Route("api/push")]
public class PushController(PushService push) : ControllerBase
{
    /// <summary>Chave pública VAPID para o front assinar a inscrição. Pública: não exige sessão.</summary>
    [AllowAnonymous]
    [HttpGet("chave-publica")]
    public ActionResult<ChavePublicaPushDto> ChavePublica() =>
        Ok(new ChavePublicaPushDto(push.ObterChavePublica()));

    /// <summary>Cria ou atualiza a inscrição deste navegador/dispositivo. Idempotente.</summary>
    [HttpPost("inscricao")]
    public async Task<IActionResult> Inscrever(InscricaoPushRequest request, CancellationToken ct)
    {
        await push.InscreverAsync(User.ObterUsuarioId(), request.Endpoint, request.ChaveP256dh, request.ChaveAuth, ct);
        return NoContent();
    }

    /// <summary>Remove a inscrição deste navegador/dispositivo, se existir.</summary>
    [HttpDelete("inscricao")]
    public async Task<IActionResult> Remover([FromQuery] string endpoint, CancellationToken ct)
    {
        await push.RemoverAsync(User.ObterUsuarioId(), endpoint, ct);
        return NoContent();
    }
}
