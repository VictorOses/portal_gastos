using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

[ApiController]
[Authorize]
[Route("api/cartoes")]
public class CartoesController(CartaoService cartoes) : ControllerBase
{
    /// <summary>Cartões ativos do usuário.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CartaoDto>>> Listar(CancellationToken ct) =>
        Ok(await cartoes.ListarAsync(User.ObterUsuarioId(), ct));

    [HttpPost]
    public async Task<ActionResult<CartaoDto>> Criar(CartaoRequest request, CancellationToken ct) =>
        Ok(await cartoes.CriarAsync(User.ObterUsuarioId(), request, ct));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<CartaoDto>> Atualizar(Guid id, CartaoRequest request, CancellationToken ct) =>
        Ok(await cartoes.AtualizarAsync(User.ObterUsuarioId(), id, request, ct));

    /// <summary>Guarda como o banco chama o cartão nos avisos (4 últimos dígitos ou nome). Devolve todos os cartões.</summary>
    [HttpPut("{id:guid}/identificacoes")]
    public async Task<ActionResult<IReadOnlyList<CartaoDto>>> Identificar(Guid id, IdentificarCartaoRequest request, CancellationToken ct) =>
        Ok(await cartoes.IdentificarAsync(User.ObterUsuarioId(), id, request.Identificacao, ct));

    /// <summary>Exclusão lógica (o cartão some da lista, os lançamentos antigos são mantidos).</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Remover(Guid id, CancellationToken ct)
    {
        await cartoes.RemoverAsync(User.ObterUsuarioId(), id, ct);
        return NoContent();
    }

    /// <summary>Desfaz a exclusão.</summary>
    [HttpPost("{id:guid}/restaurar")]
    public async Task<ActionResult<CartaoDto>> Restaurar(Guid id, CancellationToken ct) =>
        Ok(await cartoes.RestaurarAsync(User.ObterUsuarioId(), id, ct));
}
