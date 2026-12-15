using System.Globalization;
using System.Text.RegularExpressions;

namespace ApiPortalGastos.Application.Financas.Captura;

/// <summary>Compra lida da notificação do banco. O horário é o de Brasília, como no texto.</summary>
public sealed record CompraLida(string Loja, decimal Valor, DateOnly Data, TimeOnly Hora, string FinalDoCartao);

/// <summary>
/// Lê a frase que o banco envia ao aprovar uma compra, por exemplo:
/// "Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO   SAO PAULO   BRA, foi aprovada."
/// Qualquer outro texto (saldo, código, alerta) não é reconhecido e é descartado sem ser guardado.
/// </summary>
public static partial class LeitorDeNotificacaoBancaria
{
    private const int TextoMaximo = 2000;
    private const decimal ValorMaximo = 1_000_000m;

    [GeneratedRegex(
        @"compra\s+no\s+cart[ãa]o\s+final\s+(?<final>\d{4})\s+no\s+valor\s+de\s+R\$\s*(?<valor>\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}),\s*dia\s+(?<data>\d{2}/\d{2}/\d{4})\s+[àa]s\s+(?<hora>\d{1,2}:\d{2}),\s*em\s+(?<loja>.+?)\s*,?\s*foi\s+aprovada",
        RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex Compra();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex DoisOuMaisEspacos();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();

    [GeneratedRegex(@"\s+[A-Z]{3}$")]
    private static partial Regex PaisNoFim();

    public static CompraLida? Ler(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto) || texto.Length > TextoMaximo) return null;

        var m = Compra().Match(texto);
        if (!m.Success) return null;

        var valorTexto = m.Groups["valor"].Value.Replace(".", "").Replace(",", ".");
        if (!decimal.TryParse(valorTexto, NumberStyles.Number, CultureInfo.InvariantCulture, out var valor) || valor <= 0 || valor > ValorMaximo) return null;
        if (!DateOnly.TryParseExact(m.Groups["data"].Value, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var data)) return null;
        if (!TimeOnly.TryParseExact(m.Groups["hora"].Value, ["H:mm", "HH:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var hora)) return null;

        var loja = ExtrairLoja(m.Groups["loja"].Value);
        return loja.Length == 0 ? null : new CompraLida(loja, valor, data, hora, m.Groups["final"].Value);
    }

    /// <summary>
    /// O banco coloca loja, cidade e país em colunas separadas por vários espaços; a loja é a primeira coluna.
    /// Se os espaços vierem reduzidos, só o país ("BRA") é retirado do fim e o resto fica para o usuário ajustar.
    /// </summary>
    private static string ExtrairLoja(string bruto)
    {
        var colunas = DoisOuMaisEspacos().Split(bruto.Trim());
        var loja = colunas[0];
        if (colunas.Length == 1) loja = PaisNoFim().Replace(loja, string.Empty);
        return Espacos().Replace(loja, " ").Trim();
    }
}
