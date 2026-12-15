using System.Security.Cryptography;
using System.Text;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Chave que o atalho do iPhone usa para avisar compras. Só o hash fica guardado: o texto da chave aparece uma única vez,
/// quando é gerada. Ela só permite criar avisos; não lê nem altera lançamentos.
/// </summary>
public class ChaveDeCaptura : EntityBase
{
    public const int PrefixoTamanho = 8;
    private const string Marca = "pgc_";

    // EF Core
    private ChaveDeCaptura() { }

    private ChaveDeCaptura(Guid usuarioId, string hash, string prefixo)
    {
        UsuarioId = usuarioId;
        HashDaChave = hash;
        Prefixo = prefixo;
    }

    public Guid UsuarioId { get; private set; }
    /// <summary>SHA-256 da chave, em hexadecimal.</summary>
    public string HashDaChave { get; private set; } = null!;
    /// <summary>Começo da chave, só para o usuário saber qual é a ativa.</summary>
    public string Prefixo { get; private set; } = null!;
    public DateTime? RevogadaEm { get; private set; }
    public DateTime? UltimoUsoEm { get; private set; }

    public bool Ativa => RevogadaEm is null;

    public void Revogar() => RevogadaEm ??= DateTime.UtcNow;

    public void RegistrarUso() => UltimoUsoEm = DateTime.UtcNow;

    /// <summary>Cria a chave e devolve também o texto dela, que não fica guardado em lugar nenhum.</summary>
    public static (ChaveDeCaptura Entidade, string Chave) Criar(Guid usuarioId)
    {
        var aleatorio = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var chave = Marca + aleatorio;
        return (new ChaveDeCaptura(usuarioId, CalcularHash(chave), chave[..PrefixoTamanho]), chave);
    }

    public static string CalcularHash(string chave) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(chave ?? string.Empty))).ToLowerInvariant();
}
