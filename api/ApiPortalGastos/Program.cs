using System.Security.Claims;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Infra.Data.Contexto;
using ApiPortalGastos.Infra.Data.Demo;
using ApiPortalGastos.IoC;
using ApiPortalGastos.Middlewares;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddInfrastructure(builder.Configuration)
    .AddApplication();

// ---------- Autenticação JWT ----------
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.Secao));
builder.Services.AddSingleton<IGeradorDeToken, GeradorDeTokenJwt>();

var jwt = builder.Configuration.GetSection(JwtOptions.Secao).Get<JwtOptions>() ?? new JwtOptions();
// Falha já na subida se a chave não estiver configurada, em vez de dar erro 500 em cada requisição
var chaveDeAssinatura = jwt.ChaveDeAssinatura();
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Emissor,
            ValidateAudience = true,
            ValidAudience = jwt.Audiencia,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = chaveDeAssinatura,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
        };
        // O token vem de um cookie httpOnly (não fica acessível via JavaScript); o header
        // Authorization continua funcionando também (ex.: Swagger, chamadas diretas).
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                if (string.IsNullOrEmpty(context.Token) && context.Request.Cookies.TryGetValue(CookieDeAutenticacao.Nome, out var token))
                {
                    context.Token = token;
                }
                return Task.CompletedTask;
            },
        };
    });
builder.Services.AddAuthorization();

// ---------- Rate limiting (login/registro): freia tentativas repetidas de senha ----------
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
    // Atalho do iPhone: uma compra por chamada; o limite só barra abuso de uma chave vazada
    options.AddPolicy("captura", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 60,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
    // Código para dividir gastos: por usuário, para ninguém tentar adivinhar o de outra pessoa
    options.AddPolicy("compartilhamento", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? httpContext.User.FindFirstValue("sub") ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
    // Perguntas à IA: por usuário, para ninguém gastar sozinho a cota gratuita de todos
    options.AddPolicy("perguntas", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? httpContext.User.FindFirstValue("sub") ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
});

// ---------- MVC / JSON / erros ----------
builder.Services
    .AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
    .ConfigureApiBehaviorOptions(o =>
    {
        // Erros de validação também em português, no mesmo formato dos demais
        o.InvalidModelStateResponseFactory = context =>
        {
            var problema = new ValidationProblemDetails(context.ModelState)
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Dados inválidos",
                Detail = context.ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage)
                    .FirstOrDefault(m => !string.IsNullOrWhiteSpace(m)) ?? "Verifique os dados enviados.",
            };
            return new BadRequestObjectResult(problema);
        };
    });
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<TratadorDeExcecoes>();

// ---------- CORS (o front em dev usa o proxy do Vite, mas também pode chamar direto) ----------
// AllowCredentials é necessário para o cookie de autenticação atravessar domínios diferentes
// (front e API em hosts separados em produção); por isso as origens não podem ser "*".
var origensPermitidas = builder.Configuration.GetSection("Cors:Origens").Get<string[]>() ?? ["http://localhost:3000"];
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy.WithOrigins(origensPermitidas).AllowAnyMethod().AllowAnyHeader().AllowCredentials()));

// ---------- Swagger ----------
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "Portal de Gastos API", Version = "v1" });
    c.IncludeXmlComments(Path.Combine(AppContext.BaseDirectory, "ApiPortalGastos.xml"));
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "A sessão normalmente vai por cookie httpOnly (automático); use este campo só para testar com um token obtido manualmente.",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } }] = [],
    });
});

var app = builder.Build();

if (DependencyInjection.ModoDemoAtivo(app.Configuration))
{
    // Nunca em produção: os dados ficariam só na memória e sumiriam a cada reinício
    if (!app.Environment.IsDevelopment())
    {
        throw new InvalidOperationException("O modo demonstração (ModoDemo) só pode ser usado em desenvolvimento.");
    }

    using (var scope = app.Services.CreateScope())
    {
        await DadosDemo.PopularAsync(
            scope.ServiceProvider.GetRequiredService<AppDbContext>(),
            scope.ServiceProvider.GetRequiredService<IHasherDeSenha>());
    }
    app.Logger.LogWarning(
        "MODO DEMONSTRAÇÃO: banco em memória, sem banco real. Os dados somem ao parar a API. Login: {Email} / {Senha}",
        DadosDemo.Email, DadosDemo.Senha);
}

app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    // Atrás de um proxy (Render etc.) a conexão externa é HTTPS, mas chega ao container em HTTP;
    // sem isso, UseHttpsRedirection entraria em loop de redirecionamento.
    var forwardedHeadersOptions = new ForwardedHeadersOptions
    {
        ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
    };
    // O proxy do Render não é uma rede conhecida de antemão (IP varia); confiamos nele por estarmos
    // sempre atrás dele em produção (não há como a API ser acessada sem passar por ali).
    forwardedHeadersOptions.KnownNetworks.Clear();
    forwardedHeadersOptions.KnownProxies.Clear();
    app.UseForwardedHeaders(forwardedHeadersOptions);
    app.UseHsts();
    app.UseHttpsRedirection();
}

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapControllers();

// Arquivos do front (web/dist, copiados para wwwroot/ no build do Docker). Mesma origem da API,
// então o cookie de sessão não é mais um cookie de terceiros em nenhum navegador.
app.UseDefaultFiles();
app.UseStaticFiles();
// Rotas da SPA (ex.: recarregar a página num caminho interno) caem no index.html; "/api/..." não
// cai aqui porque já foi tratado por MapControllers acima.
app.MapFallbackToFile("index.html");

app.Run();

// Permite que os testes de integração subam a API (WebApplicationFactory)
public partial class Program;
