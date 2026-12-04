using System.Globalization;
using System.Text.RegularExpressions;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>
/// Leitura por aproximação para PDFs de bancos sem leitor próprio: aceita as linhas que começam com uma data e
/// terminam em um valor. Pode perder linhas ou aceitar o que não é compra, por isso o total informado pelo usuário
/// é obrigatório e a tela avisa que o resultado precisa ser conferido.
/// </summary>
public static partial class LeitorPdfGenerico
{
    private const string Meses = "JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ";
    private static readonly CultureInfo PtBr = CultureInfo.GetCultureInfo("pt-BR");
    private static readonly string[] NomesDosMeses = Meses.Split('|');

    // [ícone] data resto. Datas: dd/mm, dd/mm/aa, dd/mm/aaaa, "03 NOV", "3 de nov. de 2026"
    [GeneratedRegex(@"^(?:[^\s/]{1,4}\s+)??(?<data>\d{2}/\d{2}(?:/\d{2}(?:\d{2})?)?|\d{1,2}\s+(?:de\s+)?(?:" + Meses + @")\.?(?:\s+(?:de\s+)?\d{4})?)\s+(?<resto>.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex InicioComData();

    [GeneratedRegex(@"(?<![\d,.])(?<antes>[-−]\s*)?(?:R\$\s*)?(?<meio>[-−]\s*)?(?<numero>\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?<depois>\s*(?:-|CR)(?!\S))?(?![\d%])")]
    private static partial Regex Quantia();

    // "3/10", "- Parcela 3/10", "(3 de 10)" no fim da descrição
    [GeneratedRegex(@"\s*[-–]?\s*(?:parcela\s+|parc\.?\s*)?\(?(?<atual>\d{1,2})(?:\s*/\s*|\s+de\s+)(?<total>\d{1,2})\)?$", RegexOptions.IgnoreCase)]
    private static partial Regex ParcelaNoFim();

    // "•••• 1234" ou "**** 1234" antes da descrição: final do cartão, que não faz parte do nome da compra
    [GeneratedRegex(@"^(?:[•*]{4}|X{4})\s*\d{4}\s+")]
    private static partial Regex FinalDoCartao();

    // Compra internacional: "LOJA USD 10,00 | Cotação USD:" fica só com o nome da loja
    [GeneratedRegex(@"\s+USD\s+[\d.,]+\s*\|\s*Cota[cç][aã]o.*$", RegexOptions.IgnoreCase)]
    private static partial Regex DetalheDoCambio();

    /// <param name="competencia">Mês em que a fatura é paga ("yyyy-MM"), usado quando a data vem sem o ano.</param>
    public static IReadOnlyList<LinhaFatura> Ler(IReadOnlyList<string> linhas, string competencia)
    {
        var referencia = DateOnly.ParseExact(competencia + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var resultado = new List<LinhaFatura>();
        for (var i = 0; i < linhas.Count; i++)
        {
            if (Converter(linhas[i].Trim(), i + 1, referencia) is { } lida) resultado.Add(lida);
        }
        return resultado;
    }

    private static LinhaFatura? Converter(string linha, int numero, DateOnly referencia)
    {
        var inicio = InicioComData().Match(linha);
        if (!inicio.Success || Data(inicio.Groups["data"].Value, referencia) is not { } data) return null;
        var resto = inicio.Groups["resto"].Value;

        // Só os valores que fecham a linha (ex.: colunas "R$" e "US$")
        var finais = new List<Match>();
        var fim = resto.Length;
        foreach (var quantia in Quantia().Matches(resto).Reverse())
        {
            if (resto[(quantia.Index + quantia.Length)..fim].Trim().Length > 0) break;
            finais.Insert(0, quantia);
            fim = quantia.Index;
        }
        if (finais.Count == 0) return null;

        var escolhida = finais.LastOrDefault(q => Numero(q) != 0);
        if (escolhida is null) return null;

        var descricao = FinalDoCartao().Replace(resto[..finais[0].Index].Trim(), string.Empty);
        descricao = DetalheDoCambio().Replace(descricao, string.Empty);
        var (parcela, total) = (default(int?), default(int?));
        if (ParcelaNoFim().Match(descricao) is { Success: true } p)
        {
            var atual = int.Parse(p.Groups["atual"].Value, CultureInfo.InvariantCulture);
            var de = int.Parse(p.Groups["total"].Value, CultureInfo.InvariantCulture);
            if (atual >= 1 && atual <= de && de >= 2)
            {
                (parcela, total) = (atual, de);
                descricao = descricao[..p.Index].Trim();
            }
        }
        if (!descricao.Any(char.IsLetter) || ComecaCom(descricao, "saldo") || ComecaCom(descricao, "total")) return null;

        var negativo = escolhida.Groups["antes"].Success || escolhida.Groups["meio"].Success || escolhida.Groups["depois"].Success;
        var mencionaPagamento = descricao.Contains("pagamento", StringComparison.OrdinalIgnoreCase)
            || descricao.Contains("pagto", StringComparison.OrdinalIgnoreCase)
            || descricao.Contains("pgto", StringComparison.OrdinalIgnoreCase);
        var tipo = (negativo && mencionaPagamento)
            || ComecaCom(descricao, "pagamento recebido") || ComecaCom(descricao, "pagamento de fatura") || ComecaCom(descricao, "pagamento efetuado")
            // O C6 informa o pagamento sem sinal negativo
            || ComecaCom(descricao, "inclusao de pagamento") || ComecaCom(descricao, "inclusão de pagamento")
                ? TipoLinhaFatura.Pagamento
            : negativo || ComecaCom(descricao, "estorno") ? TipoLinhaFatura.Estorno
            : TipoLinhaFatura.Compra;

        return new LinhaFatura(numero, data, descricao, Math.Abs(Numero(escolhida)), tipo, parcela, total);
    }

    private static bool ComecaCom(string texto, string inicio) => texto.StartsWith(inicio, StringComparison.OrdinalIgnoreCase);

    private static decimal Numero(Match quantia) => decimal.Parse(quantia.Groups["numero"].Value, NumberStyles.Number, PtBr);

    /// <summary>Nulo se não for uma data válida. Sem ano, mês posterior ao do pagamento é do ano anterior.</summary>
    private static DateOnly? Data(string texto, DateOnly referencia)
    {
        var partes = texto.Replace(".", string.Empty).Split(['/', ' '], StringSplitOptions.RemoveEmptyEntries)
            .Where(p => !p.Equals("de", StringComparison.OrdinalIgnoreCase)).ToArray();
        if (!int.TryParse(partes[0], out var dia)) return null;
        var mes = int.TryParse(partes[1], out var numero)
            ? numero
            : Array.FindIndex(NomesDosMeses, m => m.Equals(partes[1], StringComparison.OrdinalIgnoreCase)) + 1;
        if (mes is < 1 or > 12) return null;

        var ano = partes.Length > 2 ? int.Parse(partes[2], CultureInfo.InvariantCulture)
            : mes > referencia.Month ? referencia.Year - 1
            : referencia.Year;
        if (ano < 100) ano += 2000;
        if (ano is < 2000 or > 2100 || dia < 1 || dia > DateTime.DaysInMonth(ano, mes)) return null;
        return new DateOnly(ano, mes, dia);
    }
}
