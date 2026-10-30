using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

[ApiController]
[Authorize]
[Route("api/historico")]
public class HistoricoController(MesService meses) : ControllerBase
{
    /// <summary>Entradas, gastos e saldo final dos últimos meses até "ate" (inclusive).</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<HistoricoItemDto>>> Obter(
        [FromQuery] string ate, [FromQuery] int quantidade = 6, CancellationToken ct = default) =>
        Ok(await meses.HistoricoAsync(User.ObterUsuarioId(), ate, quantidade, ct));
}
