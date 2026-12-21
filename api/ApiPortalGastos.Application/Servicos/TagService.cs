using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Tags do usuário. Excluir só inativa: os lançamentos antigos continuam mostrando o nome.</summary>
public class TagService(IAppDbContext db)
{
    private const int MesesDoHistorico = 12;

    /// <summary>Todas as tags (inclusive excluídas, para exibir lançamentos antigos), em ordem alfabética.</summary>
    public async Task<IReadOnlyList<TagDto>> ListarAsync(Guid usuarioId, CancellationToken ct)
    {
        var tags = await db.Tags.AsNoTracking().Where(t => t.UsuarioId == usuarioId).ToListAsync(ct);
        return tags.OrderBy(t => t.Nome, StringComparer.CurrentCultureIgnoreCase).Select(TagDto.De).ToList();
    }

    /// <summary>
    /// Descrições dos últimos meses salvos com a tag (ativa) de cada uma, uma por descrição: vale o uso mais recente.
    /// Vem da mais antiga para a mais recente. Itens sem tag própria herdam a do grupo.
    /// </summary>
    public async Task<IReadOnlyList<TagUsadaDto>> HistoricoAsync(Guid usuarioId, CancellationToken ct)
    {
        var ativas = (await db.Tags.AsNoTracking()
            .Where(t => t.UsuarioId == usuarioId && t.Ativa)
            .Select(t => t.Id)
            .ToListAsync(ct)).ToHashSet();

        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .OrderByDescending(m => m.Competencia)
            .Take(MesesDoHistorico)
            .ToListAsync(ct);

        var usos = meses
            .OrderBy(m => m.Competencia, StringComparer.Ordinal)
            .SelectMany(m => m.Lancamentos.OrderBy(l => l.Data).ThenBy(l => l.CriadoEm))
            .SelectMany(l => l.Itens
                .Select(i => (i.Descricao, TagId: i.TagId ?? l.TagId))
                .Prepend((l.Descricao, l.TagId)));

        var porDescricao = new Dictionary<string, TagUsadaDto>(StringComparer.CurrentCultureIgnoreCase);
        foreach (var (descricao, tagId) in usos)
        {
            if (tagId is not { } id || !ativas.Contains(id)) continue;
            porDescricao.Remove(descricao); // reinserir mantém a ordem do uso mais recente
            porDescricao[descricao] = new TagUsadaDto(descricao, id);
        }
        return porDescricao.Values.ToList();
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
