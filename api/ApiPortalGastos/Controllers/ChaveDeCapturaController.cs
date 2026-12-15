using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Chave que o atalho do iPhone usa para avisar compras.</summary>
[ApiController]
[Authorize]
[Route("api/chave-de-captura")]
public class ChaveDeCapturaController(ChaveDeCapturaService chaves) : ControllerBase
{
    /// <summary>Situação da chave ativa (nunca devolve o texto da chave).</summary>
    [HttpGet]
    public async Task<ActionResult<ChaveDeCapturaDto>> Obter(CancellationToken ct) =>
        Ok(await chaves.ObterAsync(User.ObterUsuarioId(), ct));

    /// <summary>Gera uma chave nova e revoga a anterior. O texto da chave só aparece nesta resposta.</summary>
    [HttpPost]
    public async Task<ActionResult<ChaveGeradaDto>> Gerar(CancellationToken ct) =>
        Ok(await chaves.GerarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Revoga a chave ativa: o atalho para de funcionar até uma nova ser gerada.</summary>
    [HttpDelete]
    public async Task<IActionResult> Revogar(CancellationToken ct)
    {
        await chaves.RevogarAsync(User.ObterUsuarioId(), ct);
        return NoContent();
    }
}
