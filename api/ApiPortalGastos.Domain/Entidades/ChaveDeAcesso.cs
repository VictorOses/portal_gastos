using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Chave de acesso (passkey): permite entrar com a biometria do aparelho, sem senha. A parte secreta nunca sai do aparelho;
/// aqui fica só a pública, que serve para conferir a assinatura e não permite entrar. O rosto ou a digital nunca chegam aqui.
/// </summary>
public class ChaveDeAcesso : EntityBase
{
    public const int MaximoPorUsuario = 10;
    public const int AparelhoTamanhoMaximo = 60;
    /// <summary>1023 bytes (limite do padrão WebAuthn) em base64url.</summary>
    public const int CredencialTamanhoMaximo = 1364;
    public const int ChavePublicaTamanhoMaximo = 2048;

    // EF Core
    private ChaveDeAcesso() { }

    public ChaveDeAcesso(Guid usuarioId, string credencial, byte[] chavePublica, uint contador, string? aparelho)
    {
        if (string.IsNullOrEmpty(credencial) || credencial.Length > CredencialTamanhoMaximo
            || chavePublica is not { Length: > 0 and <= ChavePublicaTamanhoMaximo })
        {
            throw new RegraDeNegocioException("Este aparelho enviou uma chave de acesso que o app não aceita.");
        }

        UsuarioId = usuarioId;
        Credencial = credencial;
        ChavePublica = chavePublica;
        Contador = contador;
        Aparelho = LimparAparelho(aparelho);
    }

    public Guid UsuarioId { get; private set; }
    /// <summary>Identificador da chave, criado pelo aparelho (base64url). Não é segredo.</summary>
    public string Credencial { get; private set; } = null!;
    public byte[] ChavePublica { get; private set; } = null!;
    /// <summary>Quantas vezes o aparelho usou a chave; ajuda a notar uma cópia. Os aparelhos da Apple mandam sempre 0.</summary>
    public long Contador { get; private set; }
    /// <summary>Nome para a pessoa reconhecer na lista ("iPhone").</summary>
    public string Aparelho { get; private set; } = null!;
    public DateTime? UltimoUsoEm { get; private set; }

    public void RegistrarUso(uint contador)
    {
        Contador = contador;
        UltimoUsoEm = DateTime.UtcNow;
    }

    private static string LimparAparelho(string? aparelho)
    {
        var limpo = (aparelho ?? string.Empty).Trim();
        if (limpo.Length == 0) return "Aparelho";
        return limpo.Length <= AparelhoTamanhoMaximo ? limpo : limpo[..AparelhoTamanhoMaximo];
    }
}
