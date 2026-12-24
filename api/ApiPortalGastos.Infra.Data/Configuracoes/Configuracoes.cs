using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ApiPortalGastos.Infra.Data.Configuracoes;

// Os IDs são gerados pelo domínio (Guid), nunca pelo banco. Sem ValueGeneratedNever o EF trataria
// um lançamento novo adicionado à coleção de um mês já salvo como "existente" e tentaria um UPDATE.

public class UsuarioConfiguracao : IEntityTypeConfiguration<Usuario>
{
    public void Configure(EntityTypeBuilder<Usuario> builder)
    {
        builder.ToTable("usuarios");
        builder.HasKey(u => u.Id);
        builder.Property(u => u.Id).ValueGeneratedNever();
        builder.Property(u => u.Nome).HasMaxLength(Usuario.NomeTamanhoMaximo).IsRequired();
        builder.Property(u => u.Email).HasMaxLength(Usuario.EmailTamanhoMaximo).IsRequired();
        builder.Property(u => u.SenhaHash).HasMaxLength(100).IsRequired();
        builder.HasIndex(u => u.Email).IsUnique();
    }
}

public class CartaoConfiguracao : IEntityTypeConfiguration<Cartao>
{
    public void Configure(EntityTypeBuilder<Cartao> builder)
    {
        builder.ToTable("cartoes");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        builder.Property(c => c.Nome).HasMaxLength(Cartao.NomeTamanhoMaximo).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(c => new { c.UsuarioId, c.Ativo });
    }
}

public class IdentificacaoDeCartaoConfiguracao : IEntityTypeConfiguration<IdentificacaoDeCartao>
{
    public void Configure(EntityTypeBuilder<IdentificacaoDeCartao> builder)
    {
        builder.ToTable("identificacoes_de_cartao");
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Id).ValueGeneratedNever();
        builder.Property(i => i.Texto).HasMaxLength(IdentificacaoDeCartao.TextoTamanhoMaximo).IsRequired();
        builder.Property(i => i.Chave).HasMaxLength(IdentificacaoDeCartao.TextoTamanhoMaximo).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(i => i.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<Cartao>().WithMany().HasForeignKey(i => i.CartaoId).OnDelete(DeleteBehavior.Cascade);
        // O mesmo final não pode apontar para dois cartões
        builder.HasIndex(i => new { i.UsuarioId, i.Chave }).IsUnique();
    }
}

public class MesFinanceiroConfiguracao : IEntityTypeConfiguration<MesFinanceiro>
{
    public void Configure(EntityTypeBuilder<MesFinanceiro> builder)
    {
        builder.ToTable("meses");
        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id).ValueGeneratedNever();
        builder.Property(m => m.Competencia).HasColumnType("char(7)").IsRequired();
        builder.Property(m => m.PercentualCompartilhado).HasPrecision(5, 2);
        builder.Property(m => m.Nota).HasMaxLength(MesFinanceiro.NotaTamanhoMaximo);
        builder.HasOne<Usuario>().WithMany().HasForeignKey(m => m.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(m => new { m.UsuarioId, m.Competencia }).IsUnique();

        builder.HasMany(m => m.Lancamentos).WithOne().HasForeignKey(l => l.MesId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(m => m.Lancamentos).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class LancamentoConfiguracao : IEntityTypeConfiguration<Lancamento>
{
    public void Configure(EntityTypeBuilder<Lancamento> builder)
    {
        builder.ToTable("lancamentos");
        builder.HasKey(l => l.Id);
        builder.Property(l => l.Id).ValueGeneratedNever();
        builder.Property(l => l.Descricao).HasMaxLength(Lancamento.DescricaoTamanhoMaximo).IsRequired();
        builder.Property(l => l.Categoria).HasConversion<int>();
        builder.Property(l => l.Local).HasMaxLength(LocalDaCompra.TamanhoMaximo);
        builder.Ignore(l => l.EhGasto);
        builder.Ignore(l => l.TemParcelaSeguinte);
        // Cartões e tags nunca são apagados fisicamente pelo app (só inativados)
        builder.HasOne<Cartao>().WithMany().HasForeignKey(l => l.CartaoId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Tag>().WithMany().HasForeignKey(l => l.TagId).OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(l => l.Itens).WithOne().HasForeignKey(i => i.LancamentoId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(l => l.Itens).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class ItemLancamentoConfiguracao : IEntityTypeConfiguration<ItemLancamento>
{
    public void Configure(EntityTypeBuilder<ItemLancamento> builder)
    {
        builder.ToTable("itens_lancamento");
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Id).ValueGeneratedNever();
        builder.Property(i => i.Descricao).HasMaxLength(Lancamento.DescricaoTamanhoMaximo).IsRequired();
        builder.HasOne<Tag>().WithMany().HasForeignKey(i => i.TagId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Cartao>().WithMany().HasForeignKey(i => i.CartaoId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class TagConfiguracao : IEntityTypeConfiguration<Tag>
{
    public void Configure(EntityTypeBuilder<Tag> builder)
    {
        builder.ToTable("tags");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).ValueGeneratedNever();
        builder.Property(t => t.Nome).HasMaxLength(Tag.NomeTamanhoMaximo).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(t => t.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(t => new { t.UsuarioId, t.Ativa });
    }
}

public class ApelidoDeLojaConfiguracao : IEntityTypeConfiguration<ApelidoDeLoja>
{
    public void Configure(EntityTypeBuilder<ApelidoDeLoja> builder)
    {
        builder.ToTable("apelidos_de_loja");
        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).ValueGeneratedNever();
        builder.Property(a => a.Chave).HasMaxLength(ApelidoDeLoja.DescricaoTamanhoMaximo).IsRequired();
        builder.Property(a => a.Descricao).HasMaxLength(ApelidoDeLoja.DescricaoTamanhoMaximo).IsRequired();
        builder.Property(a => a.NomeNoApp).HasMaxLength(ApelidoDeLoja.DescricaoTamanhoMaximo);
        builder.Property(a => a.Categoria).HasConversion<int?>();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(a => a.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        // Restaurar um backup apaga as tags: o vínculo continua, só sem a tag
        builder.HasOne<Tag>().WithMany().HasForeignKey(a => a.TagId).OnDelete(DeleteBehavior.SetNull);
        builder.HasIndex(a => new { a.UsuarioId, a.Chave }).IsUnique();
    }
}

public class CompraDetectadaConfiguracao : IEntityTypeConfiguration<CompraDetectada>
{
    public void Configure(EntityTypeBuilder<CompraDetectada> builder)
    {
        builder.ToTable("compras_detectadas");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        builder.Property(c => c.Loja).HasMaxLength(CompraDetectada.LojaTamanhoMaximo).IsRequired();
        builder.Property(c => c.FinalDoCartao).HasMaxLength(4).IsRequired();
        builder.Property(c => c.NomeDoCartao).HasMaxLength(IdentificacaoDeCartao.TextoTamanhoMaximo);
        builder.Property(c => c.Local).HasMaxLength(LocalDaCompra.TamanhoMaximo);
        builder.Property(c => c.Status).HasConversion<int>();
        builder.Property(c => c.ChaveDeDuplicidade).HasMaxLength(CompraDetectada.ChaveDeDuplicidadeTamanhoMaximo).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        // O mesmo aviso (iOS pode repetir) não é gravado duas vezes
        builder.HasIndex(c => new { c.UsuarioId, c.ChaveDeDuplicidade }).IsUnique();
        builder.HasIndex(c => new { c.UsuarioId, c.Status });
    }
}

public class ChaveDeCapturaConfiguracao : IEntityTypeConfiguration<ChaveDeCaptura>
{
    public void Configure(EntityTypeBuilder<ChaveDeCaptura> builder)
    {
        builder.ToTable("chaves_de_captura");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        // SHA-256 em hexadecimal: 64 caracteres. A chave em si nunca é gravada.
        builder.Property(c => c.HashDaChave).HasMaxLength(64).IsRequired();
        builder.Property(c => c.Prefixo).HasMaxLength(ChaveDeCaptura.PrefixoTamanho).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(c => c.HashDaChave).IsUnique();
        builder.HasIndex(c => c.UsuarioId);
    }
}

public class ChaveDeAcessoConfiguracao : IEntityTypeConfiguration<ChaveDeAcesso>
{
    public void Configure(EntityTypeBuilder<ChaveDeAcesso> builder)
    {
        builder.ToTable("chaves_de_acesso");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        builder.Property(c => c.Credencial).HasMaxLength(ChaveDeAcesso.CredencialTamanhoMaximo).IsRequired();
        builder.Property(c => c.ChavePublica).HasMaxLength(ChaveDeAcesso.ChavePublicaTamanhoMaximo).IsRequired();
        builder.Property(c => c.Aparelho).HasMaxLength(ChaveDeAcesso.AparelhoTamanhoMaximo).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(c => c.Credencial).IsUnique();
        builder.HasIndex(c => c.UsuarioId);
    }
}

public class InscricaoPushConfiguracao : IEntityTypeConfiguration<InscricaoPush>
{
    public void Configure(EntityTypeBuilder<InscricaoPush> builder)
    {
        builder.ToTable("inscricoes_push");
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Id).ValueGeneratedNever();
        builder.Property(i => i.Endpoint).HasMaxLength(InscricaoPush.EndpointTamanhoMaximo).IsRequired();
        builder.Property(i => i.ChaveP256dh).HasMaxLength(InscricaoPush.ChaveTamanhoMaximo).IsRequired();
        builder.Property(i => i.ChaveAuth).HasMaxLength(InscricaoPush.ChaveTamanhoMaximo).IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(i => i.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(i => i.Endpoint).IsUnique();
    }
}

public class CompartilhamentoConfiguracao : IEntityTypeConfiguration<Compartilhamento>
{
    public void Configure(EntityTypeBuilder<Compartilhamento> builder)
    {
        builder.ToTable("compartilhamentos");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        // Duas pessoas aceitando o mesmo código ao mesmo tempo: só a primeira grava
        builder.Property(c => c.Codigo).HasMaxLength(Compartilhamento.CodigoTamanho).IsConcurrencyToken();
        builder.Property(c => c.Inicio).HasColumnType("char(7)");
        builder.Property(c => c.Fim).HasColumnType("char(7)");
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.DonoId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.ConvidadoId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(c => c.Codigo).IsUnique();
        // Uma pessoa por vez em cada direção; as encerradas ficam para os meses anteriores
        builder.HasIndex(c => c.DonoId).IsUnique().HasFilter("\"Fim\" IS NULL").HasDatabaseName("IX_compartilhamentos_DonoId_aberto");
        builder.HasIndex(c => c.ConvidadoId).IsUnique().HasFilter("\"Fim\" IS NULL").HasDatabaseName("IX_compartilhamentos_ConvidadoId_aberto");
    }
}

public class CategoriaOcultaConfiguracao : IEntityTypeConfiguration<CategoriaOculta>
{
    public void Configure(EntityTypeBuilder<CategoriaOculta> builder)
    {
        builder.ToTable("categorias_ocultas");
        // Uma linha por categoria escondida de cada usuário
        builder.HasKey(c => new { c.UsuarioId, c.Categoria });
        builder.Property(c => c.Categoria).HasConversion<int>();
        builder.Property(c => c.APartirDe).HasColumnType("char(7)").IsRequired();
        builder.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
    }
}
