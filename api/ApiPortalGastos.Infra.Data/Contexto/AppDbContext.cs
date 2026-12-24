using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Entidades;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Infra.Data.Contexto;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IAppDbContext
{
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<Cartao> Cartoes => Set<Cartao>();
    public DbSet<IdentificacaoDeCartao> IdentificacoesDeCartao => Set<IdentificacaoDeCartao>();
    public DbSet<MesFinanceiro> Meses => Set<MesFinanceiro>();
    public DbSet<Lancamento> Lancamentos => Set<Lancamento>();
    public DbSet<CategoriaOculta> CategoriasOcultas => Set<CategoriaOculta>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<ApelidoDeLoja> ApelidosDeLoja => Set<ApelidoDeLoja>();
    public DbSet<CompraDetectada> ComprasDetectadas => Set<CompraDetectada>();
    public DbSet<ChaveDeCaptura> ChavesDeCaptura => Set<ChaveDeCaptura>();
    public DbSet<ChaveDeAcesso> ChavesDeAcesso => Set<ChaveDeAcesso>();
    public DbSet<InscricaoPush> InscricoesPush => Set<InscricaoPush>();
    public DbSet<Compartilhamento> Compartilhamentos => Set<Compartilhamento>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // Valores em reais com centavos
        configurationBuilder.Properties<decimal>().HavePrecision(12, 2);
    }
}
