using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

/// <summary>Administração de usuários. Todas as ações exigem administrador (conferido no serviço).</summary>
[ApiController]
[Authorize]
[Route("api/usuarios")]
public class UsuariosController(UsuarioAdminService usuarios) : ControllerBase
{
    /// <summary>Lista as contas cadastradas (sem senhas).</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<UsuarioAdminDto>>> Listar(CancellationToken ct) =>
        Ok(await usuarios.ListarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Gera uma senha temporária aleatória. O texto só aparece nesta resposta.</summary>
    [HttpPost("{id:guid}/redefinir-senha")]
    public async Task<ActionResult<SenhaTemporariaDto>> RedefinirSenha(Guid id, CancellationToken ct) =>
        Ok(await usuarios.RedefinirSenhaAsync(User.ObterUsuarioId(), id, ct));

    /// <summary>Exclui a conta e todos os dados dela. Não há como desfazer.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Excluir(Guid id, CancellationToken ct)
    {
        await usuarios.ExcluirAsync(User.ObterUsuarioId(), id, ct);
        return NoContent();
    }
}
