using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

[ApiController]
[Authorize]
[Route("api/busca")]
public class BuscaController(BuscaService busca) : ControllerBase
{
    /// <summary>
    /// Gastos de "de" até "ate" (yyyy-MM, até 24 meses) cuja descrição, item de grupo, tag ou valor bate com o termo
    /// (palavras em qualquer ordem, sem diferenciar acento nem maiúscula). Devolve o total, o total de cada mês e os lançamentos encontrados.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<BuscaResultadoDto>> Buscar(
        [FromQuery] string? termo, [FromQuery] string de, [FromQuery] string ate, CancellationToken ct) =>
        Ok(await busca.BuscarAsync(User.ObterUsuarioId(), termo, de, ate, ct));
}
