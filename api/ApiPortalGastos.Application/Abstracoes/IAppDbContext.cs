using ApiPortalGastos.Domain.Entidades;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Abstracoes;

public interface IAppDbContext
{
    DbSet<Usuario> Usuarios { get; }
    DbSet<Cartao> Cartoes { get; }
    DbSet<IdentificacaoDeCartao> IdentificacoesDeCartao { get; }
    DbSet<MesFinanceiro> Meses { get; }
    DbSet<Lancamento> Lancamentos { get; }
    DbSet<CategoriaOculta> CategoriasOcultas { get; }
    DbSet<Tag> Tags { get; }
    DbSet<ApelidoDeLoja> ApelidosDeLoja { get; }
    DbSet<CompraDetectada> ComprasDetectadas { get; }
    DbSet<ChaveDeCaptura> ChavesDeCaptura { get; }
    DbSet<ChaveDeAcesso> ChavesDeAcesso { get; }
    DbSet<InscricaoPush> InscricoesPush { get; }
    DbSet<Compartilhamento> Compartilhamentos { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

public interface IHasherDeSenha
{
    string Gerar(string senha);
    bool Verificar(string senha, string hash);
}

public interface IGeradorDeToken
{
    (string Token, DateTime ExpiraEm) Gerar(Usuario usuario);
}
