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
        var identificacoes = await db.IdentificacoesDeCartao.AsNoTracking().Where(i => i.UsuarioId == usuarioId).ToListAsync(ct);
        return cartoes.Select(c => CartaoDto.De(c, identificacoes)).ToList();
    }

    public async Task<CartaoDto> CriarAsync(Guid usuarioId, CartaoRequest request, CancellationToken ct)
    {
        var cartao = new Cartao(usuarioId, request.Nome, request.Limite, request.DiaFechamento);
        db.Cartoes.Add(cartao);
        await DefinirIdentificacoesAsync(cartao, request.Identificacoes, ct);
        await db.SaveChangesAsync(ct);
        return await ParaDtoAsync(cartao, ct);
    }

    public async Task<CartaoDto> AtualizarAsync(Guid usuarioId, Guid id, CartaoRequest request, CancellationToken ct)
    {
        var cartao = await ObterAsync(usuarioId, id, ct);
        cartao.Atualizar(request.Nome, request.Limite, request.DiaFechamento);
        await DefinirIdentificacoesAsync(cartao, request.Identificacoes, ct);
        await db.SaveChangesAsync(ct);
        return await ParaDtoAsync(cartao, ct);
    }

    /// <summary>
    /// Aprende como o banco chama o cartão. Se a identificação era de outro, passa para este: é assim que o usuário corrige
    /// uma escolha errada. Devolve todos os cartões, porque dois podem ter mudado.
    /// </summary>
    public async Task<IReadOnlyList<CartaoDto>> IdentificarAsync(Guid usuarioId, Guid id, string identificacao, CancellationToken ct)
    {
        var cartao = await ObterAsync(usuarioId, id, ct);
        if (!cartao.Ativo) throw new NaoEncontradoException("Cartão não encontrado.");

        var nova = new IdentificacaoDeCartao(usuarioId, id, identificacao);
        var existentes = await db.IdentificacoesDeCartao.Where(i => i.UsuarioId == usuarioId).ToListAsync(ct);
        var atual = existentes.FirstOrDefault(i => i.Chave == nova.Chave);
        if (atual?.CartaoId != id)
        {
            ValidarQuantidade(existentes.Count(i => i.CartaoId == id) + 1);
            if (atual is null) db.IdentificacoesDeCartao.Add(nova);
            else atual.MoverPara(id);
            await db.SaveChangesAsync(ct);
        }
        return await ListarAsync(usuarioId, ct);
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
        return await ParaDtoAsync(cartao, ct);
    }

    /// <summary>Troca a lista do cartão. A de um cartão excluído pode ser reaproveitada; a de um ativo, não.</summary>
    private async Task DefinirIdentificacoesAsync(Cartao cartao, IReadOnlyList<string>? textos, CancellationToken ct)
    {
        if (textos is null) return;

        var novas = textos.Select(t => new IdentificacaoDeCartao(cartao.UsuarioId, cartao.Id, t)).DistinctBy(i => i.Chave).ToList();
        ValidarQuantidade(novas.Count);

        var existentes = await db.IdentificacoesDeCartao.Where(i => i.UsuarioId == cartao.UsuarioId).ToListAsync(ct);
        foreach (var nova in novas)
        {
            var atual = existentes.FirstOrDefault(i => i.Chave == nova.Chave);
            if (atual is null)
            {
                db.IdentificacoesDeCartao.Add(nova);
            }
            else if (atual.CartaoId != cartao.Id)
            {
                var dono = await db.Cartoes.FirstAsync(c => c.Id == atual.CartaoId, ct);
                if (dono.Ativo) throw new RegraDeNegocioException($"“{atual.Texto}” já identifica o cartão {dono.Nome}.");
                atual.MoverPara(cartao.Id);
            }
        }
        db.IdentificacoesDeCartao.RemoveRange(existentes.Where(i => i.CartaoId == cartao.Id && novas.All(n => n.Chave != i.Chave)));
    }

    private static void ValidarQuantidade(int quantidade)
    {
        if (quantidade > IdentificacaoDeCartao.MaximoPorCartao)
        {
            throw new RegraDeNegocioException($"Cada cartão pode ter até {IdentificacaoDeCartao.MaximoPorCartao} identificações.");
        }
    }

    private async Task<CartaoDto> ParaDtoAsync(Cartao cartao, CancellationToken ct) =>
        CartaoDto.De(cartao, await db.IdentificacoesDeCartao.AsNoTracking().Where(i => i.CartaoId == cartao.Id).ToListAsync(ct));

    private async Task<Cartao> ObterAsync(Guid usuarioId, Guid id, CancellationToken ct) =>
        await db.Cartoes.FirstOrDefaultAsync(c => c.Id == id && c.UsuarioId == usuarioId, ct)
        ?? throw new NaoEncontradoException("Cartão não encontrado.");
}
