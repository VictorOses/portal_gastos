using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Infra.Data.Arquivos;
using ApiPortalGastos.Infra.Data.Contexto;
using ApiPortalGastos.Infra.Data.Demo;
using ApiPortalGastos.Infra.Data.Ia;
using ApiPortalGastos.Infra.Data.Seguranca;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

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
        // Chaves de acesso (Face ID etc.): o domínio e as origens vêm do appsettings
        services.AddSingleton(new ChaveDeAcessoConfig(
            configuration["ChaveDeAcesso:Dominio"], configuration.GetSection("ChaveDeAcesso:Origens").GetChildren().Select(o => o.Value)));
        services.AddSingleton<IVerificadorDeChaveDeAcesso, VerificadorFido2>();
        services.AddSingleton(new PedidosDeChaveDeAcesso(TimeProvider.System));
        // E-mails administradores de partida (Admin__Emails no ambiente). Sem lista, só quem tem o campo no banco.
        services.AddSingleton(new AdministradoresConfig(configuration["Admin:Emails"]));
        // Chaves VAPID do Web Push (Push__ChavePublica/Push__ChavePrivada). Sem configuração, o envio vira no-op.
        // Push__Assunto é opcional (valor padrão em PushConfig quando ausente).
        services.AddSingleton(new PushConfig(
            configuration["Push:ChavePublica"], configuration["Push:ChavePrivada"], configuration["Push:Assunto"]));

        // "Pergunte ao app" (Gemini__Chave no ambiente). Sem chave, o recurso fica escondido.
        services.AddSingleton(new GeminiConfig(configuration["Gemini:Chave"], configuration["Gemini:Modelo"], int.TryParse(configuration["Gemini:LimiteDiario"], out var limite) ? limite : null));
        services.AddSingleton(sp => new MedidorDePerguntas(sp.GetRequiredService<GeminiConfig>(), TimeProvider.System));
        services.AddSingleton<IInterpretadorDePergunta>(sp => new InterpretadorGemini(
            sp.GetRequiredService<GeminiConfig>(),
            // Um cliente para a vida toda da API; renova a conexão para acompanhar mudanças de DNS
            new HttpClient(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(10) }),
            sp.GetRequiredService<ILogger<InterpretadorGemini>>()));

        return services;
    }

    public static bool ModoDemoAtivo(IConfiguration configuration) =>
        bool.TryParse(configuration[DadosDemo.ChaveConfiguracao], out var ativo) && ativo;

    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<AuthService>();
        services.AddScoped<ChaveDeAcessoService>();
        services.AddScoped<CartaoService>();
        services.AddScoped<TagService>();
        services.AddScoped<MesService>();
        services.AddScoped<InsightsService>();
        services.AddScoped<BuscaService>();
        services.AddScoped<PerguntaService>();
        services.AddScoped<BackupService>();
        services.AddScoped<FaturaService>();
        services.AddScoped<ApelidoService>();
        services.AddScoped<CapturaService>();
        services.AddScoped<ChaveDeCapturaService>();
        services.AddScoped<UsuarioAdminService>();
        services.AddScoped<PushService>();
        services.AddScoped<CompartilhamentoService>();

        return services;
    }
}
