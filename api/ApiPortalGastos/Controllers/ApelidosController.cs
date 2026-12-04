using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Vínculos entre descrições de fatura e nomes usados no app.</summary>
[ApiController]
[Authorize]
[Route("api/apelidos")]
public class ApelidosController(ApelidoService apelidos) : ControllerBase
{
    /// <summary>Lista os vínculos salvos.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ApelidoDto>>> Listar(CancellationToken ct) =>
        Ok(await apelidos.ListarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Cria ou substitui o vínculo de uma descrição.</summary>
    [HttpPut]
    public async Task<ActionResult<ApelidoDto>> Salvar(ApelidoRequest request, CancellationToken ct) =>
        Ok(await apelidos.SalvarAsync(User.ObterUsuarioId(), request, ct));

    /// <summary>Apaga um vínculo. Não altera lançamentos.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Remover(Guid id, CancellationToken ct)
    {
        await apelidos.RemoverAsync(User.ObterUsuarioId(), id, ct);
        return NoContent();
    }
}
