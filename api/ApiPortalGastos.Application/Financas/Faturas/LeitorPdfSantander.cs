using System.Globalization;
using System.Text.RegularExpressions;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>
/// Fatura do cartão Santander, a partir das linhas de texto do PDF. Lê o "Detalhamento da Fatura" e confere a soma
/// com o "Resumo da Fatura": se não bater, recusa o arquivo em vez de mostrar uma conferência incompleta.
/// Nome, número do cartão e demais dados pessoais são ignorados.
/// </summary>
public static partial class LeitorPdfSantander
{
    private const string InicioDoDetalhamento = "Detalhamento da Fatura";
    private const string InicioDoResumo = "Resumo da Fatura";
    private const string Valor = @"-?\d{1,3}(?:\.\d{3})*,\d{2}";
    private static readonly CultureInfo PtBr = CultureInfo.GetCultureInfo("pt-BR");

    // [ícone] dd/mm DESCRIÇÃO [parcela] valor em R$ [valor em US$]
    [GeneratedRegex(@"^(?:[^\s/]{1,4}\s+)?(?<data>\d{2}/\d{2})\s+(?<descricao>.+?)(?:\s+(?<parcela>\d{2}/\d{2}))?\s+(?<valor>" + Valor + @")(?:\s+" + Valor + @")?$")]
    private static partial Regex Lancamento();

    [GeneratedRegex(Valor)]
    private static partial Regex Quantia();

    public static bool Reconhece(IReadOnlyList<string> linhas) =>
        linhas.Any(l => l.Contains("Santander", StringComparison.OrdinalIgnoreCase))
        && linhas.Any(l => l.Contains(InicioDoDetalhamento, StringComparison.OrdinalIgnoreCase));

    /// <param name="competencia">Mês em que a fatura é paga ("yyyy-MM"): as datas do PDF vêm sem o ano.</param>
    public static IReadOnlyList<LinhaFatura> Ler(IReadOnlyList<string> linhas, string competencia)
    {
        var referencia = DateOnly.ParseExact(competencia + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var resultado = new List<LinhaFatura>();
        var noDetalhamento = false;

        for (var i = 0; i < linhas.Count; i++)
        {
            var linha = linhas[i].Trim();
            if (linha.Contains(InicioDoDetalhamento, StringComparison.OrdinalIgnoreCase)) noDetalhamento = true;
            else if (linha.StartsWith(InicioDoResumo, StringComparison.OrdinalIgnoreCase)) noDetalhamento = false;
            else if (noDetalhamento && Lancamento().Match(linha) is { Success: true } m)
            {
                var valor = Numero(m.Groups["valor"].Value);
                if (valor == 0) continue; // ex.: anuidade isenta

                var descricao = m.Groups["descricao"].Value.Trim();
                var tipo = valor > 0 ? TipoLinhaFatura.Compra
                    : descricao.StartsWith("PAGAMENTO", StringComparison.OrdinalIgnoreCase) ? TipoLinhaFatura.Pagamento
                    : TipoLinhaFatura.Estorno;
                var (parcela, total) = Parcela(m.Groups["parcela"].Value);

                resultado.Add(new LinhaFatura(i + 1, Data(m.Groups["data"].Value, referencia), descricao, Math.Abs(valor), tipo, parcela, total));
            }
        }

        ConferirComResumo(linhas, resultado);
        return resultado;
    }

    private static void ConferirComResumo(IReadOnlyList<string> linhas, List<LinhaFatura> lidas)
    {
        var brasil = DoResumo(linhas, "Total Despesas/Débitos no Brasil")
            ?? throw new RegraDeNegocioException("Não encontrei o resumo da fatura no PDF, então não dá para garantir que a leitura está completa.");
        var despesas = brasil + (DoResumo(linhas, "Total Despesas/Débitos no Exterior") ?? 0);
        var creditos = DoResumo(linhas, "Total de créditos") ?? 0;

        var compras = lidas.Where(l => l.Tipo == TipoLinhaFatura.Compra).Sum(l => l.Valor);
        var estornos = lidas.Where(l => l.Tipo == TipoLinhaFatura.Estorno).Sum(l => l.Valor);
        if (compras != despesas || estornos != creditos)
        {
            throw new RegraDeNegocioException(string.Format(PtBr,
                "A leitura do PDF não bateu com o resumo da fatura (despesas lidas {0:C}, no resumo {1:C}; créditos lidos {2:C}, no resumo {3:C}).",
                compras, despesas, estornos, creditos));
        }
    }

    private static decimal? DoResumo(IReadOnlyList<string> linhas, string rotulo)
    {
        var linha = linhas.FirstOrDefault(l => l.Contains(rotulo, StringComparison.OrdinalIgnoreCase));
        if (linha is null) return null;
        var quantia = Quantia().Match(linha);
        return quantia.Success ? Math.Abs(Numero(quantia.Value)) : null;
    }

    private static decimal Numero(string texto) => decimal.Parse(texto, NumberStyles.Number, PtBr);

    /// <summary>Mês depois do mês de pagamento só pode ser do ano anterior (ex.: compra de dezembro paga em janeiro).</summary>
    private static DateOnly Data(string texto, DateOnly referencia)
    {
        var dia = int.Parse(texto[..2], CultureInfo.InvariantCulture);
        var mes = int.Parse(texto[3..], CultureInfo.InvariantCulture);
        var ano = mes > referencia.Month ? referencia.Year - 1 : referencia.Year;
        if (mes is < 1 or > 12 || dia < 1 || dia > DateTime.DaysInMonth(ano, mes))
        {
            throw new RegraDeNegocioException($"Data inválida no PDF: {texto}. Confira o mês escolhido.");
        }
        return new DateOnly(ano, mes, dia);
    }

    private static (int? Atual, int? Total) Parcela(string texto)
    {
        if (texto.Length == 0) return (null, null);
        var atual = int.Parse(texto[..2], CultureInfo.InvariantCulture);
        var total = int.Parse(texto[3..], CultureInfo.InvariantCulture);
        return atual >= 1 && atual <= total ? (atual, total) : (null, null);
    }
}
