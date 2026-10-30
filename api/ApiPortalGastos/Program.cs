using System.Text.Json.Serialization;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Infra.Data.Contexto;
using ApiPortalGastos.Infra.Data.Demo;
using ApiPortalGastos.IoC;
using ApiPortalGastos.Middlewares;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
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
    });
builder.Services.AddAuthorization();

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
var origensPermitidas = builder.Configuration.GetSection("Cors:Origens").Get<string[]>() ?? ["http://localhost:3000"];
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy.WithOrigins(origensPermitidas).AllowAnyMethod().AllowAnyHeader()));

// ---------- Swagger ----------
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "Portal de Gastos API", Version = "v1" });
    c.IncludeXmlComments(Path.Combine(AppContext.BaseDirectory, "ApiPortalGastos.xml"));
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "Cole o token retornado por /api/auth/login",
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

app.MapControllers();

app.Run();

// Permite que os testes de integração subam a API (WebApplicationFactory)
public partial class Program;
