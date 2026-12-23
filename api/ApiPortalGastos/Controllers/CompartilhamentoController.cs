using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace ApiPortalGastos.Controllers;

/// <summary>Dividir gastos: mostrar os próprios compartilhados para outra conta e ver os de quem divide com o usuário.</summary>
[ApiController]
[Authorize]
[Route("api/compartilhamento")]
public class CompartilhamentoController(CompartilhamentoService compartilhamento) : ControllerBase
{
    /// <summary>Código em aberto, para quem o usuário mostra e de quem ele vê.</summary>
    [HttpGet]
    public async Task<ActionResult<CompartilhamentoDto>> Obter(CancellationToken ct) =>
        Ok(await compartilhamento.ObterAsync(User.ObterUsuarioId(), ct));

    /// <summary>Gera um código de uso único, válido por 24 horas. O anterior deixa de valer.</summary>
    [HttpPost("codigo")]
    public async Task<ActionResult<CompartilhamentoDto>> GerarCodigo(CancellationToken ct) =>
        Ok(await compartilhamento.GerarCodigoAsync(User.ObterUsuarioId(), ct));

    /// <summary>Cancela o código que ainda não foi usado.</summary>
    [HttpDelete("codigo")]
    public async Task<ActionResult<CompartilhamentoDto>> CancelarCodigo(CancellationToken ct) =>
        Ok(await compartilhamento.CancelarCodigoAsync(User.ObterUsuarioId(), ct));

    /// <summary>Mostra de quem é o código e quanto seria a parte do usuário neste mês. Não grava nada.</summary>
    [HttpPost("conferir")]
    [EnableRateLimiting("compartilhamento")]
    public async Task<ActionResult<PreviaDoCompartilhamentoDto>> Conferir(CodigoDeCompartilhamentoRequest request, CancellationToken ct) =>
        Ok(await compartilhamento.ConferirAsync(User.ObterUsuarioId(), request, ct));

    /// <summary>Aceita: a parte do usuário passa a contar nos gastos dele a partir do mês atual.</summary>
    [HttpPost("aceitar")]
    [EnableRateLimiting("compartilhamento")]
    public async Task<ActionResult<CompartilhamentoDto>> Aceitar(CodigoDeCompartilhamentoRequest request, CancellationToken ct) =>
        Ok(await compartilhamento.AceitarAsync(User.ObterUsuarioId(), request, ct));

    /// <summary>Para de mostrar os próprios compartilhados, a partir do mês atual.</summary>
    [HttpDelete("mostrando")]
    public async Task<ActionResult<CompartilhamentoDto>> PararDeMostrar(CancellationToken ct) =>
        Ok(await compartilhamento.PararDeMostrarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Para de ver os compartilhados da outra pessoa, a partir do mês atual.</summary>
    [HttpDelete("vendo")]
    public async Task<ActionResult<CompartilhamentoDto>> PararDeVer(CancellationToken ct) =>
        Ok(await compartilhamento.PararDeVerAsync(User.ObterUsuarioId(), ct));
}
