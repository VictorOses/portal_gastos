using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Compras avisadas pelo atalho do iPhone, aguardando a revisão do usuário.</summary>
[ApiController]
[Authorize]
[Route("api/compras-detectadas")]
public class ComprasDetectadasController(CapturaService capturas) : ControllerBase
{
    /// <summary>Pendentes e as tratadas nos últimos 7 dias.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CompraDetectadaDto>>> Listar(CancellationToken ct) =>
        Ok(await capturas.ListarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Marca como incluída. O lançamento em si é criado pelo fluxo normal de novo lançamento.</summary>
    [HttpPost("{id:guid}/incluida")]
    public async Task<ActionResult<CompraDetectadaDto>> Incluir(Guid id, CancellationToken ct) =>
        Ok(await capturas.DefinirStatusAsync(User.ObterUsuarioId(), id, StatusCompraDetectada.Incluida, ct));

    /// <summary>Marca como descartada: não será lançada.</summary>
    [HttpPost("{id:guid}/descartada")]
    public async Task<ActionResult<CompraDetectadaDto>> Descartar(Guid id, CancellationToken ct) =>
        Ok(await capturas.DefinirStatusAsync(User.ObterUsuarioId(), id, StatusCompraDetectada.Descartada, ct));

    /// <summary>Volta para a lista de pendentes (desfazer).</summary>
    [HttpPost("{id:guid}/pendente")]
    public async Task<ActionResult<CompraDetectadaDto>> VoltarParaPendente(Guid id, CancellationToken ct) =>
        Ok(await capturas.DefinirStatusAsync(User.ObterUsuarioId(), id, StatusCompraDetectada.Pendente, ct));

    /// <summary>Define ou apaga (vazio) o local de um aviso pendente.</summary>
    [HttpPut("{id:guid}/local")]
    public async Task<ActionResult<CompraDetectadaDto>> DefinirLocal(Guid id, LocalDaCompraRequest request, CancellationToken ct) =>
        Ok(await capturas.DefinirLocalAsync(User.ObterUsuarioId(), id, request.Local, ct));
}
