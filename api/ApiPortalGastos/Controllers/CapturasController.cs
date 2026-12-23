using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace ApiPortalGastos.Controllers;

/// <summary>Entrada dos avisos de compra enviados pelo atalho do iPhone.</summary>
[ApiController]
[AllowAnonymous]
[Route("api/capturas")]
[EnableRateLimiting("captura")]
public class CapturasController(CapturaService capturas) : ControllerBase
{
    /// <summary>
    /// Recebe o texto da notificação do banco. Sem cookie: a identificação é a chave de captura, no cabeçalho
    /// X-Chave-Captura. Só cria avisos; nunca lança nada no mês.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<CapturaResultadoDto>> Receber(
        [FromHeader(Name = "X-Chave-Captura")] string? chave, CapturaRequest request, CancellationToken ct) =>
        Ok(await capturas.ReceberAsync(chave, request.Texto, request.Local, ct));
}
