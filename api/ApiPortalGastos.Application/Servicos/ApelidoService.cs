using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Vínculos que a conciliação aprendeu com o usuário.</summary>
public class ApelidoService(IAppDbContext db)
{
    public async Task<IReadOnlyList<ApelidoDto>> ListarAsync(Guid usuarioId, CancellationToken ct)
    {
        var apelidos = await db.ApelidosDeLoja.AsNoTracking().Where(a => a.UsuarioId == usuarioId).ToListAsync(ct);
        return apelidos.OrderBy(a => a.Descricao, StringComparer.CurrentCultureIgnoreCase).Select(ApelidoDto.De).ToList();
    }

    /// <summary>Cria ou substitui o vínculo da mesma loja.</summary>
    public async Task<ApelidoDto> SalvarAsync(Guid usuarioId, ApelidoRequest request, CancellationToken ct)
    {
        var chave = ApelidoDeLoja.GerarChave(request.Descricao);
        var apelido = await db.ApelidosDeLoja.FirstOrDefaultAsync(a => a.UsuarioId == usuarioId && a.Chave == chave, ct);
        if (apelido is null)
        {
            apelido = new ApelidoDeLoja(usuarioId, request.Descricao);
            db.ApelidosDeLoja.Add(apelido);
        }

        if (request.Ignorar)
        {
            apelido.IgnorarSempre();
        }
        else
        {
            if (request.TagId is { } tagId && !await db.Tags.AnyAsync(t => t.Id == tagId && t.UsuarioId == usuarioId, ct))
            {
                throw new NaoEncontradoException("Tag não encontrada.");
            }
            apelido.Vincular(request.NomeNoApp ?? string.Empty, request.Categoria, request.TagId);
        }

        await db.SaveChangesAsync(ct);
        return ApelidoDto.De(apelido);
    }

    public async Task RemoverAsync(Guid usuarioId, Guid id, CancellationToken ct)
    {
        var apelido = await db.ApelidosDeLoja.FirstOrDefaultAsync(a => a.Id == id && a.UsuarioId == usuarioId, ct)
            ?? throw new NaoEncontradoException("Vínculo não encontrado.");
        db.ApelidosDeLoja.Remove(apelido);
        await db.SaveChangesAsync(ct);
    }
}
