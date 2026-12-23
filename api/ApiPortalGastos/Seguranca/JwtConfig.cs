using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Entidades;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace ApiPortalGastos.Seguranca;

public class JwtOptions
{
    public const string Secao = "Jwt";

    /// <summary>Chave de assinatura (mínimo 32 caracteres). Em produção, configure por variável de ambiente.</summary>
    public string Chave { get; set; } = "";
    public string Emissor { get; set; } = "portal-de-gastos-api";
    public string Audiencia { get; set; } = "portal-de-gastos-web";
    public int ExpiracaoHoras { get; set; } = 24;

    public SymmetricSecurityKey ChaveDeAssinatura()
    {
        if (Encoding.UTF8.GetByteCount(Chave) < 32)
        {
            throw new InvalidOperationException("Jwt:Chave precisa ter pelo menos 32 caracteres. Veja api/README.md.");
        }
        return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Chave));
    }
}

public class GeradorDeTokenJwt(IOptions<JwtOptions> options) : IGeradorDeToken
{
    public (string Token, DateTime ExpiraEm) Gerar(Usuario usuario)
    {
        var config = options.Value;
        var expiraEm = DateTime.UtcNow.AddHours(config.ExpiracaoHoras);

        var token = new JwtSecurityToken(
            issuer: config.Emissor,
            audience: config.Audiencia,
            claims:
            [
                new Claim(JwtRegisteredClaimNames.Sub, usuario.Id.ToString()),
                new Claim(JwtRegisteredClaimNames.Email, usuario.Email),
                new Claim(JwtRegisteredClaimNames.Name, usuario.Nome),
                new Claim(JwtRegisteredClaimNames.Iat, DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(), ClaimValueTypes.Integer64),
            ],
            expires: expiraEm,
            signingCredentials: new SigningCredentials(config.ChaveDeAssinatura(), SecurityAlgorithms.HmacSha256));

        return (new JwtSecurityTokenHandler().WriteToken(token), expiraEm);
    }
}

public static class ClaimsExtensions
{
    private static readonly TimeSpan EntradaRecente = TimeSpan.FromMinutes(10);

    public static Guid ObterUsuarioId(this ClaimsPrincipal user)
    {
        var valor = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return Guid.TryParse(valor, out var id)
            ? id
            : throw new Domain.Excecoes.NaoAutorizadoException("Sessão inválida. Entre novamente.");
    }

    /// <summary>A sessão foi aberta há poucos minutos: a pessoa acabou de provar quem é.</summary>
    public static bool AcabouDeEntrar(this ClaimsPrincipal user) =>
        long.TryParse(user.FindFirstValue(JwtRegisteredClaimNames.Iat), out var emitido)
        && DateTimeOffset.UtcNow - DateTimeOffset.FromUnixTimeSeconds(emitido) <= EntradaRecente;
}
