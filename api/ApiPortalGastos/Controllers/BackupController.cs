using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Backup no mesmo formato do arquivo .json do front.</summary>
[ApiController]
[Authorize]
[Route("api/backup")]
public class BackupController(BackupService backup) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<BackupArquivo>> Exportar(CancellationToken ct) =>
        Ok(await backup.ExportarAsync(User.ObterUsuarioId(), ct));

    /// <param name="substituir">true para apagar os dados atuais da conta e usar os do arquivo.</param>
    [HttpPost]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<ActionResult<ImportacaoResultadoDto>> Importar(
        BackupArquivo arquivo, [FromQuery] bool substituir = false, CancellationToken ct = default) =>
        Ok(await backup.ImportarAsync(User.ObterUsuarioId(), arquivo, substituir, ct));
}
