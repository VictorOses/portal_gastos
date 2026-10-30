using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>
/// Meses ("yyyy-MM") e seus lançamentos. Toda operação devolve o mês recalculado.
/// Meses nunca editados são derivados do anterior e salvos na primeira alteração.
/// </summary>
[ApiController]
[Authorize]
[Route("api/meses/{competencia:regex(^\\d{{4}}-\\d{{2}}$)}")]
public class MesesController(MesService meses, InsightsService insights) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<MesDto>> Obter(string competencia, CancellationToken ct) =>
        Ok(await meses.ObterAsync(User.ObterUsuarioId(), competencia, ct));

    /// <summary>Tendência, categoria que mais mudou, gasto por tag, maiores lançamentos, projeção e evolução por categoria.</summary>
    [HttpGet("insights")]
    public async Task<ActionResult<InsightsDto>> ObterInsights(string competencia, CancellationToken ct) =>
        Ok(await insights.ObterAsync(User.ObterUsuarioId(), competencia, ct));

    /// <summary>Atualiza salário e/ou reserva desejada (campos nulos não são alterados).</summary>
    [HttpPatch]
    public async Task<ActionResult<MesDto>> Atualizar(string competencia, AtualizarMesRequest request, CancellationToken ct) =>
        Ok(await meses.AtualizarAsync(User.ObterUsuarioId(), competencia, request, ct));

    [HttpPost("lancamentos")]
    public async Task<ActionResult<MesDto>> AdicionarLancamento(string competencia, NovoLancamentoRequest request, CancellationToken ct) =>
        Ok(await meses.AdicionarLancamentoAsync(User.ObterUsuarioId(), competencia, request, ct));

    [HttpPut("lancamentos/{id:guid}")]
    public async Task<ActionResult<MesDto>> AtualizarLancamento(string competencia, Guid id, AtualizarLancamentoRequest request, CancellationToken ct) =>
        Ok(await meses.AtualizarLancamentoAsync(User.ObterUsuarioId(), competencia, id, request, ct));

    [HttpDelete("lancamentos/{id:guid}")]
    public async Task<ActionResult<MesDto>> RemoverLancamento(string competencia, Guid id, CancellationToken ct) =>
        Ok(await meses.RemoverLancamentoAsync(User.ObterUsuarioId(), competencia, id, ct));

    /// <summary>Esconde a categoria a partir deste mês (os lançamentos ficam salvos, mas param de contar).</summary>
    [HttpPut("categorias-ocultas/{categoria}")]
    public async Task<ActionResult<MesDto>> OcultarCategoria(string competencia, CategoriaLancamento categoria, CancellationToken ct) =>
        Ok(await meses.OcultarCategoriaAsync(User.ObterUsuarioId(), competencia, categoria, ct));

    /// <summary>Mostra a categoria de novo (volta a contar em todos os meses).</summary>
    [HttpDelete("categorias-ocultas/{categoria}")]
    public async Task<ActionResult<MesDto>> MostrarCategoria(string competencia, CategoriaLancamento categoria, CancellationToken ct) =>
        Ok(await meses.MostrarCategoriaAsync(User.ObterUsuarioId(), competencia, categoria, ct));

    /// <summary>Apaga o que foi salvo neste mês (salário, reserva, saldo anterior informado e lançamentos). Ele volta a ser derivado automaticamente do mês anterior.</summary>
    [HttpDelete]
    public async Task<ActionResult<MesDto>> Resetar(string competencia, CancellationToken ct) =>
        Ok(await meses.ResetarAsync(User.ObterUsuarioId(), competencia, ct));
}
