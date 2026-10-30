using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;

namespace ApiPortalGastos.Infra.Data.Contexto;

/// <summary>Configura o EF Core para PostgreSQL (ex.: banco gerenciado do Render).</summary>
public static class PostgresConfig
{
    public static void Configurar(DbContextOptionsBuilder options, string connectionString) =>
        options.UseNpgsql(ParaFormatoNpgsql(connectionString));

    /// <summary>
    /// Provedores como o Render entregam a connection string no formato URI (postgres://usuario:senha@host:porta/banco),
    /// mas o Npgsql espera pares chave=valor. Converte quando necessário; já no formato certo, devolve como veio.
    /// </summary>
    public static string ParaFormatoNpgsql(string connectionString)
    {
        if (!connectionString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
            && !connectionString.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return connectionString;
        }

        var uri = new Uri(connectionString);
        var userInfo = uri.UserInfo.Split(':', 2);
        return new Npgsql.NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = Uri.UnescapeDataString(userInfo[0]),
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : null,
            SslMode = Npgsql.SslMode.Require,
        }.ConnectionString;
    }
}

/// <summary>Usada só pelo "dotnet ef". Lê a mesma connection string da API (user-secrets/variável de ambiente);
/// se não houver nenhuma configurada, cai num valor fixo (suficiente para "migrations add", que não conecta).</summary>
public class AppDbContextDesignTimeFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var configuration = new ConfigurationBuilder()
            .AddUserSecrets("portal-de-gastos-api")
            .AddEnvironmentVariables()
            .Build();

        var connectionString = configuration.GetConnectionString("PortalGastos")
            ?? "Host=localhost;Database=portal_gastos;Username=postgres;";

        var options = new DbContextOptionsBuilder<AppDbContext>();
        PostgresConfig.Configurar(options, connectionString);
        return new AppDbContext(options.Options);
    }
}
