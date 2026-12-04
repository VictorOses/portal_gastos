using System.Globalization;
using System.Text.RegularExpressions;
using ApiPortalGastos.Application.Abstracoes;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>
/// Total da fatura escrito no próprio PDF, nos bancos em que se sabe o rótulo. Uma fatura traz vários valores
/// parecidos (mínimo, limite, parcelamento): por isso só vale o rótulo exato de cada banco.
/// </summary>
public static partial class TotalImpressoNoPdf
{
    /// <param name="Total">Nulo quando o banco foi reconhecido, mas o total não foi encontrado.</param>
    public sealed record Resultado(string Banco, decimal? Total);

    [GeneratedRegex(@"fatura no valor de\s+R\$\s*(?<valor>\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex RotuloNubank();

    [GeneratedRegex(@"Valor da fatura:\s*R\$\s*(?<valor>\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex RotuloC6();

    /// <summary>Nulo se o PDF não for de um banco conhecido.</summary>
    public static Resultado? Procurar(TextoDePdf texto)
    {
        var linhas = texto.Inteiras.Concat(texto.PorColuna).ToList();
        if (Contem("Nu Pagamentos")) return new Resultado("Nubank", Valor(RotuloNubank()));
        if (Contem("C6 Bank")) return new Resultado("C6", Valor(RotuloC6()));
        return null;

        bool Contem(string marca) => linhas.Any(l => l.Contains(marca, StringComparison.OrdinalIgnoreCase));

        decimal? Valor(Regex rotulo)
        {
            var achado = linhas.Select(l => rotulo.Match(l)).FirstOrDefault(m => m.Success);
            return achado is null ? null : decimal.Parse(achado.Groups["valor"].Value, NumberStyles.Number, CultureInfo.GetCultureInfo("pt-BR"));
        }
    }
}
