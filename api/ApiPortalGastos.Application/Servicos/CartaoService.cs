using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

public class CartaoService(IAppDbContext db)
{
    public async Task<IReadOnlyList<CartaoDto>> ListarAsync(Guid usuarioId, CancellationToken ct)
    {
        var cartoes = await db.Cartoes.AsNoTracking()
            .Where(c => c.UsuarioId == usuarioId && c.Ativo)
            .OrderBy(c => c.CriadoEm)
            .ToListAsync(ct);
        return cartoes.Select(CartaoDto.De).ToList();
    }

    public async Task<CartaoDto> CriarAsync(Guid usuarioId, CartaoRequest request, CancellationToken ct)
    {
        var cartao = new Cartao(usuarioId, request.Nome, request.Limite, request.DiaFechamento);
        db.Cartoes.Add(cartao);
        await db.SaveChangesAsync(ct);
        return CartaoDto.De(cartao);
    }

    public async Task<CartaoDto> AtualizarAsync(Guid usuarioId, Guid id, CartaoRequest request, CancellationToken ct)
    {
        var cartao = await ObterAsync(usuarioId, id, ct);
        cartao.Atualizar(request.Nome, request.Limite, request.DiaFechamento);
        await db.SaveChangesAsync(ct);
        return CartaoDto.De(cartao);
    }

    /// <summary>Exclusão lógica: os lançamentos antigos continuam apontando para o cartão.</summary>
    public async Task RemoverAsync(Guid usuarioId, Guid id, CancellationToken ct)
    {
        var cartao = await ObterAsync(usuarioId, id, ct);
        cartao.Inativar();
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Desfaz uma exclusão.</summary>
    public async Task<CartaoDto> RestaurarAsync(Guid usuarioId, Guid id, CancellationToken ct)
    {
        var cartao = await ObterAsync(usuarioId, id, ct);
        cartao.Ativar();
        await db.SaveChangesAsync(ct);
        return CartaoDto.De(cartao);
    }

    private async Task<Cartao> ObterAsync(Guid usuarioId, Guid id, CancellationToken ct) =>
        await db.Cartoes.FirstOrDefaultAsync(c => c.Id == id && c.UsuarioId == usuarioId, ct)
        ?? throw new NaoEncontradoException("Cartão não encontrado.");
}
