using System.Globalization;
using System.Text.RegularExpressions;

namespace ApiPortalGastos.Application.Financas.Captura;

/// <summary>Compra lida da notificação do banco. O horário é o de Brasília, como no texto.</summary>
public sealed record CompraLida(string Loja, decimal Valor, DateOnly Data, TimeOnly Hora, string FinalDoCartao, string? NomeDoCartao = null);

/// <summary>
/// Lê a frase que o banco envia ao aprovar uma compra. Em vez de um regex por banco (frase inteira),
/// extrai cada elemento essencial (valor, data, hora, loja e, se houver, o final do cartão) de forma independente, com
/// uma regex pequena e focada por elemento — assim reconhece notificações de bancos novos sem mudar código,
/// desde que contenham os mesmos elementos e indiquem que é uma compra aprovada.
/// Exemplos reconhecidos:
/// Nubank: "Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO   SAO PAULO   BRA, foi aprovada."
/// C6 Bank: "Compra aprovada no cartão final 1234, de R$ 9,99, em LOJA EXEMPLO   SAO PAULO   BRA, em 15/12/2026, às 13:24."
/// Itaú: "Compra aprovada de R$ 9,99 em LOJA EXEMPLO no dia 15/12 às 13:24 no seu cartão NOME." (sem final do
/// cartão, que fica vazio, e sem ano; o nome do cartão vai à parte)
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

    // Nome do cartão (Itaú). Só logo depois da hora, onde o banco o coloca: solta, a regra pegaria outras palavras da frase.
    [GeneratedRegex(@"\d{1,2}:\d{2}\s+no\s+seu\s+cart[ãa]o\s+(?>(?:de\s+(?:cr[ée]dito|d[ée]bito)\b\s*)?)(?!final\b)(?<nome>[^.,\r\n]+)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex NomeDoCartaoRegex();

    [GeneratedRegex(@"R\$\s*(?<valor>\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ValorRegex();

    [GeneratedRegex(@"\d{2}/\d{2}/\d{4}", RegexOptions.CultureInvariant)]
    private static partial Regex DataRegex();

    // Data sem ano só vale logo depois de "dia" ou "em", para não confundir com outros números com barra
    [GeneratedRegex(@"\b(?:dia|em)\s+(?<data>\d{2}/\d{2})(?![/\d])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex DataSemAnoRegex();

    [GeneratedRegex(@"\d{1,2}:\d{2}", RegexOptions.CultureInvariant)]
    private static partial Regex HoraRegex();

    // Candidatos a loja: tudo que vem depois de "em " até a próxima vírgula, ponto, "no dia dd/MM" ou fim.
    [GeneratedRegex(@"\bem\s+(?<loja>.+?)(?=,|\.|$|\s+no\s+dia\s+\d{2}/\d{2})", RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex CandidatoLojaRegex();

    // Um candidato que começa com data (ex.: "em 19/12/2026") não é loja.
    [GeneratedRegex(@"^\s*\d{2}/\d{2}", RegexOptions.CultureInvariant)]
    private static partial Regex ComecaComDataRegex();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex DoisOuMaisEspacos();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();

    [GeneratedRegex(@"\s+[A-Z]{3}$")]
    private static partial Regex PaisNoFim();

    /// <param name="hoje">Data em Brasília, usada quando o banco não informa o ano.</param>
    public static CompraLida? Ler(string? texto, DateOnly? hoje = null)
    {
        if (string.IsNullOrWhiteSpace(texto) || texto.Length > TextoMaximo) return null;
        if (!IndicaCompraAprovada().IsMatch(texto) || IndicaCompraRecusada().IsMatch(texto)) return null;

        // Nem todo banco informa o final (o Itaú manda o nome do cartão): nesse caso fica vazio
        var mFinal = FinalDoCartaoRegex().Match(texto);

        var mValor = ValorRegex().Match(texto);
        if (!mValor.Success) return null;

        var mHora = HoraRegex().Match(texto);
        if (!mHora.Success) return null;

        var lojaBruta = ExtrairCandidatoLoja(texto);
        if (lojaBruta is null) return null;

        var valorTexto = mValor.Groups["valor"].Value.Replace(".", "").Replace(",", ".");
        if (!decimal.TryParse(valorTexto, NumberStyles.Number, CultureInfo.InvariantCulture, out var valor) || valor <= 0 || valor > ValorMaximo) return null;
        if (LerData(texto, hoje ?? DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3))) is not { } data) return null;
        if (!TimeOnly.TryParseExact(mHora.Value, ["H:mm", "HH:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var hora)) return null;

        var loja = ExtrairLoja(lojaBruta);
        if (loja.Length == 0) return null;
        var nome = mFinal.Success ? string.Empty : NomeDoCartaoRegex().Match(texto).Groups["nome"].Value.Trim();
        return new CompraLida(loja, valor, data, hora, mFinal.Groups["final"].Value, nome.Length == 0 ? null : nome);
    }

    private static DateOnly? LerData(string texto, DateOnly hoje)
    {
        var completa = DataRegex().Match(texto);
        if (completa.Success) return Converter(completa.Value);

        var semAno = DataSemAnoRegex().Match(texto);
        if (!semAno.Success) return null;

        // Sem ano: é o atual, salvo se cair no futuro (compra de 31/12 avisada em 01/01)
        var diaEMes = semAno.Groups["data"].Value;
        var noAnoAtual = Converter($"{diaEMes}/{hoje.Year}");
        return noAnoAtual <= hoje.AddDays(2) ? noAnoAtual : Converter($"{diaEMes}/{hoje.Year - 1}");

        static DateOnly? Converter(string valor) =>
            DateOnly.TryParseExact(valor, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var data) ? data : null;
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
