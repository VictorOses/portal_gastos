using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Infra.Data.Arquivos;
using ApiPortalGastos.Infra.Data.Contexto;
using ApiPortalGastos.Infra.Data.Demo;
using ApiPortalGastos.Infra.Data.Seguranca;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.IoC;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        if (ModoDemoAtivo(configuration))
        {
            // Modo demonstração: banco em memória, sem banco real (ver DadosDemo)
            services.AddDbContext<AppDbContext>(DadosDemo.ConfigurarBanco);
        }
        else
        {
            var connectionString = configuration.GetConnectionString("PortalGastos")
                ?? throw new InvalidOperationException(
                    "Connection string \"PortalGastos\" não configurada. Veja api/README.md (dotnet user-secrets), " +
                    "ou rode sem banco com \"pnpm dev:demo\" na raiz do projeto.");

            services.AddDbContext<AppDbContext>(options => PostgresConfig.Configurar(options, connectionString));
        }
        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddSingleton<IHasherDeSenha, HasherDeSenhaBCrypt>();
        services.AddSingleton<IExtratorDePdf, ExtratorDePdfPig>();
        // E-mails administradores de partida (Admin__Emails no ambiente). Sem lista, só quem tem o campo no banco.
        services.AddSingleton(new AdministradoresConfig(configuration["Admin:Emails"]));
        // Chaves VAPID do Web Push (Push__ChavePublica/Push__ChavePrivada). Sem configuração, o envio vira no-op.
        // Push__Assunto é opcional (valor padrão em PushConfig quando ausente).
        services.AddSingleton(new PushConfig(
            configuration["Push:ChavePublica"], configuration["Push:ChavePrivada"], configuration["Push:Assunto"]));

        return services;
    }

    public static bool ModoDemoAtivo(IConfiguration configuration) =>
        bool.TryParse(configuration[DadosDemo.ChaveConfiguracao], out var ativo) && ativo;

    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<AuthService>();
        services.AddScoped<CartaoService>();
        services.AddScoped<TagService>();
        services.AddScoped<MesService>();
        services.AddScoped<InsightsService>();
        services.AddScoped<BuscaService>();
        services.AddScoped<BackupService>();
        services.AddScoped<FaturaService>();
        services.AddScoped<ApelidoService>();
        services.AddScoped<CapturaService>();
        services.AddScoped<ChaveDeCapturaService>();
        services.AddScoped<UsuarioAdminService>();
        services.AddScoped<PushService>();

        return services;
    }
}
