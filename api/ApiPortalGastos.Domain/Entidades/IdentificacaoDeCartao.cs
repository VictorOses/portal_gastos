using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Como o banco chama um cartão nos avisos de compra: os 4 últimos dígitos ("1234") ou o nome dele. Um cartão pode ter
/// várias (o virtual costuma ter outro final), mas cada uma aponta para um cartão só.
/// </summary>
public partial class IdentificacaoDeCartao : EntityBase
{
    public const int TextoTamanhoMaximo = 60;
    public const int MaximoPorCartao = 10;

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();

    // EF Core
    private IdentificacaoDeCartao() { }

    public IdentificacaoDeCartao(Guid usuarioId, Guid cartaoId, string texto)
    {
        var limpo = Espacos().Replace(texto ?? string.Empty, " ").Trim();
        if (limpo.Length == 0) throw new RegraDeNegocioException("Informe o final ou o nome do cartão.");
        if (limpo.Length > TextoTamanhoMaximo) throw new RegraDeNegocioException($"A identificação do cartão deve ter até {TextoTamanhoMaximo} caracteres.");
        if (PareceNumeroCompleto(limpo)) throw new RegraDeNegocioException("Informe só os 4 últimos números do cartão, nunca o número completo.");
        if (limpo.All(char.IsAsciiDigit) && limpo.Length != 4) throw new RegraDeNegocioException("O final do cartão deve ter 4 números.");

        UsuarioId = usuarioId;
        CartaoId = cartaoId;
        Texto = limpo;
        Chave = GerarChave(limpo);
    }

    public Guid UsuarioId { get; private set; }
    public Guid CartaoId { get; private set; }
    public string Texto { get; private set; } = null!;
    /// <summary>Sem acentos nem maiúsculas, para reconhecer o mesmo nome escrito de outro jeito.</summary>
    public string Chave { get; private set; } = null!;

    public void MoverPara(Guid cartaoId) => CartaoId = cartaoId;

    /// <summary>Mais de 4 dígitos pode ser o número do cartão, que nunca é guardado.</summary>
    public static bool PareceNumeroCompleto(string texto) => texto.Count(char.IsDigit) > 4;

    public static string GerarChave(string texto)
    {
        var semAcentos = new string((texto ?? string.Empty).Normalize(NormalizationForm.FormD)
            .Where(ch => CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
            .ToArray()).ToLowerInvariant();
        return Espacos().Replace(semAcentos, " ").Trim();
    }
}
