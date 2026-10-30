using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Infra.Data.Contexto;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace ApiPortalGastos.Tests;

/// <summary>Banco em memória por teste. Não usa MySQL.</summary>
public sealed class Ambiente
{
    private readonly DbContextOptions<AppDbContext> _options = new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options;

    public Guid UsuarioId { get; }

    public Ambiente()
    {
        using var db = NovoContexto();
        var usuario = new Usuario("Teste", "teste@exemplo.com", "hash");
        db.Usuarios.Add(usuario);
        db.SaveChanges();
        UsuarioId = usuario.Id;
    }

    /// <summary>Cada chamada simula uma requisição nova (contexto novo, sem cache do EF).</summary>
    public AppDbContext NovoContexto() => new(_options);
}

public sealed class HasherFalso : IHasherDeSenha
{
    public string Gerar(string senha) => $"hash:{senha}";
    public bool Verificar(string senha, string hash) => hash == $"hash:{senha}";
}

public sealed class GeradorDeTokenFalso : IGeradorDeToken
{
    public (string Token, DateTime ExpiraEm) Gerar(Usuario usuario) => ($"token-{usuario.Id}", DateTime.UtcNow.AddHours(1));
}
