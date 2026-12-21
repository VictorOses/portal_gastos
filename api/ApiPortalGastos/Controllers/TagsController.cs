using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

[ApiController]
[Authorize]
[Route("api/tags")]
public class TagsController(TagService tags) : ControllerBase
{
    /// <summary>Tags do usuário, inclusive as excluídas (Ativa = false), para exibir lançamentos antigos.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TagDto>>> Listar(CancellationToken ct) =>
        Ok(await tags.ListarAsync(User.ObterUsuarioId(), ct));

    /// <summary>Descrições já usadas com a tag de cada uma, para sugerir a tag num lançamento novo.</summary>
    [HttpGet("historico")]
    public async Task<ActionResult<IReadOnlyList<TagUsadaDto>>> Historico(CancellationToken ct) =>
        Ok(await tags.HistoricoAsync(User.ObterUsuarioId(), ct));

    [HttpPost]
    public async Task<ActionResult<TagDto>> Criar(TagRequest request, CancellationToken ct) =>
        Ok(await tags.CriarAsync(User.ObterUsuarioId(), request, ct));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<TagDto>> Renomear(Guid id, TagRequest request, CancellationToken ct) =>
        Ok(await tags.RenomearAsync(User.ObterUsuarioId(), id, request, ct));

    /// <summary>Exclusão lógica (some da lista de escolha; os lançamentos mantêm a tag).</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Remover(Guid id, CancellationToken ct)
    {
        await tags.RemoverAsync(User.ObterUsuarioId(), id, ct);
        return NoContent();
    }

    /// <summary>Desfaz a exclusão.</summary>
    [HttpPost("{id:guid}/restaurar")]
    public async Task<ActionResult<TagDto>> Restaurar(Guid id, CancellationToken ct) =>
        Ok(await tags.RestaurarAsync(User.ObterUsuarioId(), id, ct));
}
