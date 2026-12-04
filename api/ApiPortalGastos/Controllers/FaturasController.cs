using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Conferência de faturas de cartão com os lançamentos do app.</summary>
[ApiController]
[Authorize]
[Route("api/faturas")]
public class FaturasController(FaturaService faturas) : ControllerBase
{
    /// <summary>Compara um CSV do Nubank ou do C6, ou um PDF (Santander ou leitura genérica), com o mês escolhido e o anterior. Não grava nada.</summary>
    [HttpPost("analisar")]
    [RequestSizeLimit(4_000_000)]
    public async Task<ActionResult<AnaliseFaturaDto>> Analisar(AnalisarFaturaRequest request, CancellationToken ct) =>
        Ok(await faturas.AnalisarAsync(User.ObterUsuarioId(), request, ct));
}
