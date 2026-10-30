using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Tags do usuário. Excluir só inativa: os lançamentos antigos continuam mostrando o nome.</summary>
public class TagService(IAppDbContext db)
{
    /// <summary>Todas as tags (inclusive excluídas, para exibir lançamentos antigos), em ordem alfabética.</summary>
    public async Task<IReadOnlyList<TagDto>> ListarAsync(Guid usuarioId, CancellationToken ct)
    {
        var tags = await db.Tags.AsNoTracking().Where(t => t.UsuarioId == usuarioId).ToListAsync(ct);
        return tags.OrderBy(t => t.Nome, StringComparer.CurrentCultureIgnoreCase).Select(TagDto.De).ToList();
    }

    public async Task<TagDto> CriarAsync(Guid usuarioId, TagRequest request, CancellationToken ct)
    {
        var tag = new Tag(usuarioId, request.Nome);
        await GarantirNomeLivreAsync(usuarioId, tag.Nome, tag.Id, ct);
        db.Tags.Add(tag);
        await db.SaveChangesAsync(ct);
        return TagDto.De(tag);
    }

    public async Task<TagDto> RenomearAsync(Guid usuarioId, Guid id, TagRequest request, CancellationToken ct)
    {
        var tag = await ObterAsync(usuarioId, id, ct);
        tag.Renomear(request.Nome);
        await GarantirNomeLivreAsync(usuarioId, tag.Nome, tag.Id, ct);
        await db.SaveChangesAsync(ct);
        return TagDto.De(tag);
    }

    /// <summary>Exclusão lógica: some da lista de escolha, mas os lançamentos mantêm a tag.</summary>
    public async Task RemoverAsync(Guid usuarioId, Guid id, CancellationToken ct)
    {
        var tag = await ObterAsync(usuarioId, id, ct);
        tag.Inativar();
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Desfaz uma exclusão.</summary>
    public async Task<TagDto> RestaurarAsync(Guid usuarioId, Guid id, CancellationToken ct)
    {
        var tag = await ObterAsync(usuarioId, id, ct);
        await GarantirNomeLivreAsync(usuarioId, tag.Nome, tag.Id, ct);
        tag.Ativar();
        await db.SaveChangesAsync(ct);
        return TagDto.De(tag);
    }

    /// <summary>Cria as tags sugeridas para uma conta nova (sem salvar).</summary>
    public static IEnumerable<Tag> Sugeridas(Guid usuarioId) => Tag.Sugestoes.Select(nome => new Tag(usuarioId, nome));

    /// <summary>Duas tags ativas não podem ter o mesmo nome (ignorando maiúsculas).</summary>
    private async Task GarantirNomeLivreAsync(Guid usuarioId, string nome, Guid idAtual, CancellationToken ct)
    {
        var nomes = await db.Tags.AsNoTracking()
            .Where(t => t.UsuarioId == usuarioId && t.Ativa && t.Id != idAtual)
            .Select(t => t.Nome)
            .ToListAsync(ct);
        if (nomes.Any(n => string.Equals(n, nome, StringComparison.CurrentCultureIgnoreCase)))
        {
            throw new ConflitoException($"Já existe uma tag chamada \"{nome}\".");
        }
    }

    private async Task<Tag> ObterAsync(Guid usuarioId, Guid id, CancellationToken ct) =>
        await db.Tags.FirstOrDefaultAsync(t => t.Id == id && t.UsuarioId == usuarioId, ct)
        ?? throw new NaoEncontradoException("Tag não encontrada.");
}
