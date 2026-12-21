using System.Globalization;
using System.Text.RegularExpressions;

namespace ApiPortalGastos.Application.Financas.Captura;

/// <summary>Compra lida da notificação do banco. O horário é o de Brasília, como no texto.</summary>
public sealed record CompraLida(string Loja, decimal Valor, DateOnly Data, TimeOnly Hora, string FinalDoCartao);

/// <summary>
/// Lê a frase que o banco envia ao aprovar uma compra. Em vez de um regex por banco (frase inteira),
/// extrai cada elemento essencial (final do cartão, valor, data, hora, loja) de forma independente, com
/// uma regex pequena e focada por elemento — assim reconhece notificações de bancos novos sem mudar código,
/// desde que contenham os mesmos elementos e indiquem que é uma compra aprovada.
/// Exemplos reconhecidos:
/// Nubank: "Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO   SAO PAULO   BRA, foi aprovada."
/// C6 Bank: "Compra aprovada no cartão final 1234, de R$ 9,99, em LOJA EXEMPLO   SAO PAULO   BRA, em 15/12/2026, às 13:24."
/// Qualquer outro texto (saldo, código, alerta, propaganda) não é reconhecido e é descartado sem ser guardado.
/// </summary>
public static partial class LeitorDeNotificacaoBancaria
{
    private const int TextoMaximo = 2000;
    private const decimal ValorMaximo = 1_000_000m;

    // Exige que o texto fale de "compra" e, em algum ponto depois, de "aprovad[a/o]" — descarta saldo,
    // código de verificação, propaganda, fatura fechada etc.
    [GeneratedRegex(@"\bcompra\b.*?\baprovad", RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex IndicaCompraAprovada();

    // Compra recusada também tem "compra" e "aprovada". Só com as palavras coladas, para não descartar avisos
    // aprovados que tenham "não" em outra frase (ex.: "Caso não reconheça, ligue para o banco").
    [GeneratedRegex(@"\bn[ãa]o\s+(?:foi\s+)?aprovad", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex IndicaCompraRecusada();

    [GeneratedRegex(@"cart[ãa]o\s+final\s+(?<final>\d{4})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex FinalDoCartaoRegex();

    [GeneratedRegex(@"R\$\s*(?<valor>\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ValorRegex();

    [GeneratedRegex(@"\d{2}/\d{2}/\d{4}", RegexOptions.CultureInvariant)]
    private static partial Regex DataRegex();

    [GeneratedRegex(@"\d{1,2}:\d{2}", RegexOptions.CultureInvariant)]
    private static partial Regex HoraRegex();

    // Candidatos a loja: tudo que vem depois de "em " até a próxima vírgula, ponto ou fim de string.
    [GeneratedRegex(@"\bem\s+(?<loja>.+?)(?=,|\.|$)", RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex CandidatoLojaRegex();

    // Um candidato que começa com data (ex.: "em 19/12/2026") não é loja.
    [GeneratedRegex(@"^\s*\d{2}/\d{2}/\d{4}", RegexOptions.CultureInvariant)]
    private static partial Regex ComecaComDataRegex();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex DoisOuMaisEspacos();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();

    [GeneratedRegex(@"\s+[A-Z]{3}$")]
    private static partial Regex PaisNoFim();

    public static CompraLida? Ler(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto) || texto.Length > TextoMaximo) return null;
        if (!IndicaCompraAprovada().IsMatch(texto) || IndicaCompraRecusada().IsMatch(texto)) return null;

        var mFinal = FinalDoCartaoRegex().Match(texto);
        if (!mFinal.Success) return null;

        var mValor = ValorRegex().Match(texto);
        if (!mValor.Success) return null;

        var mData = DataRegex().Match(texto);
        if (!mData.Success) return null;

        var mHora = HoraRegex().Match(texto);
        if (!mHora.Success) return null;

        var lojaBruta = ExtrairCandidatoLoja(texto);
        if (lojaBruta is null) return null;

        var valorTexto = mValor.Groups["valor"].Value.Replace(".", "").Replace(",", ".");
        if (!decimal.TryParse(valorTexto, NumberStyles.Number, CultureInfo.InvariantCulture, out var valor) || valor <= 0 || valor > ValorMaximo) return null;
        if (!DateOnly.TryParseExact(mData.Value, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var data)) return null;
        if (!TimeOnly.TryParseExact(mHora.Value, ["H:mm", "HH:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var hora)) return null;

        var loja = ExtrairLoja(lojaBruta);
        return loja.Length == 0 ? null : new CompraLida(loja, valor, data, hora, mFinal.Groups["final"].Value);
    }

    /// <summary>
    /// Escolhe, entre as ocorrências de "em ...", a primeira que não é seguida imediatamente por uma data
    /// (ex.: em "... em LOJA ..., em 19/12/2026, às 10:32." o segundo "em" introduz a data, não a loja).
    /// </summary>
    private static string? ExtrairCandidatoLoja(string texto)
    {
        foreach (Match candidato in CandidatoLojaRegex().Matches(texto))
        {
            var valor = candidato.Groups["loja"].Value;
            if (!ComecaComDataRegex().IsMatch(valor)) return valor;
        }
        return null;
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
