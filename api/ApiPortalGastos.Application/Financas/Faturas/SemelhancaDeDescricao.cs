using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>Compara a descrição do banco ("PAG*PadariaCentral") com a anotada pelo usuário ("Padaria").</summary>
public static partial class SemelhancaDeDescricao
{
    private const int TamanhoMinimo = 3;
    private const int TamanhoMinimoParaPrefixo = 4;

    /// <summary>Prefixos de maquininha e palavras que não identificam a loja.</summary>
    private static readonly HashSet<string> Ignoradas = ["pag", "ifd", "emv", "estorno", "parcela", "ltda", "com", "das", "dos"];

    [GeneratedRegex(@"(?<=\p{Ll})(?=\p{Lu})")]
    private static partial Regex FronteiraDeMaiuscula();

    /// <summary>Palavras que identificam a loja: sem acento, em minúsculas, sem números soltos e prefixos.</summary>
    public static IReadOnlyList<string> Palavras(string descricao)
    {
        var separada = FronteiraDeMaiuscula().Replace(descricao ?? string.Empty, " ");
        var limpa = new StringBuilder();
        foreach (var c in separada.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            limpa.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }

        return limpa.ToString()
            .Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(p => p.Length >= TamanhoMinimo && !p.All(char.IsDigit) && !Ignoradas.Contains(p))
            .Distinct()
            .ToList();
    }

    /// <summary>0 = nada em comum; 1 = todas as palavras da descrição mais curta aparecem na outra.</summary>
    public static double Nota(string a, string b)
    {
        var palavrasA = Palavras(a);
        var palavrasB = Palavras(b);
        if (palavrasA.Count == 0 || palavrasB.Count == 0) return 0;

        var (menor, maior) = palavrasA.Count <= palavrasB.Count ? (palavrasA, palavrasB) : (palavrasB, palavrasA);
        return (double)menor.Count(p => maior.Any(q => Combinam(p, q))) / menor.Count;
    }

    public static bool Parecidas(string a, string b) => Nota(a, b) > 0;

    /// <summary>Iguais, ou uma é o começo da outra (os bancos cortam nomes: "mercadol").</summary>
    private static bool Combinam(string a, string b) =>
        a == b || (Math.Min(a.Length, b.Length) >= TamanhoMinimoParaPrefixo
                   && (a.StartsWith(b, StringComparison.Ordinal) || b.StartsWith(a, StringComparison.Ordinal)));
}
