using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Chave de acesso do atalho do iPhone: uma ativa por usuário.</summary>
public class ChaveDeCapturaService(IAppDbContext db)
{
    public async Task<ChaveDeCapturaDto> ObterAsync(Guid usuarioId, CancellationToken ct)
    {
        var ativa = await db.ChavesDeCaptura.AsNoTracking()
            .Where(c => c.UsuarioId == usuarioId && c.RevogadaEm == null)
            .OrderByDescending(c => c.CriadoEm)
            .FirstOrDefaultAsync(ct);
        return ativa is null ? ChaveDeCapturaDto.Nenhuma : ChaveDeCapturaDto.De(ativa);
    }

    /// <summary>Gera uma chave nova e revoga as anteriores. O texto da chave só existe nesta resposta.</summary>
    public async Task<ChaveGeradaDto> GerarAsync(Guid usuarioId, CancellationToken ct)
    {
        var anteriores = await db.ChavesDeCaptura.Where(c => c.UsuarioId == usuarioId && c.RevogadaEm == null).ToListAsync(ct);
        foreach (var anterior in anteriores) anterior.Revogar();

        var (entidade, chave) = ChaveDeCaptura.Criar(usuarioId);
        db.ChavesDeCaptura.Add(entidade);
        await db.SaveChangesAsync(ct);
        return new ChaveGeradaDto(chave, ChaveDeCapturaDto.De(entidade));
    }

    public async Task RevogarAsync(Guid usuarioId, CancellationToken ct)
    {
        var ativas = await db.ChavesDeCaptura.Where(c => c.UsuarioId == usuarioId && c.RevogadaEm == null).ToListAsync(ct);
        foreach (var chave in ativas) chave.Revogar();
        await db.SaveChangesAsync(ct);
    }
}
