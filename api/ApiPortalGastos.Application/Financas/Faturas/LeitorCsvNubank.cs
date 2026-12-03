using System.Text.RegularExpressions;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>Fatura do cartão Nubank em CSV: <c>date,title,amount</c>. A parcela vem no fim do título.</summary>
public static partial class LeitorCsvNubank
{
    private static readonly string[] Cabecalho = ["date", "title", "amount"];

    [GeneratedRegex(@"\s*-\s*Parcela\s+(\d{1,3})/(\d{1,3})\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex SufixoDeParcela();

    public static IReadOnlyList<LinhaFatura> Ler(string conteudo) =>
        LeitorCsv.Ler(conteudo, ',', Cabecalho, "Nubank").Select(l => Converter(l.Numero, l.Campos)).ToList();

    private static LinhaFatura Converter(int numero, string[] campos)
    {
        var data = LeitorCsv.Data(campos[0], numero, "yyyy-MM-dd", "dd/MM/yyyy");
        var descricao = campos[1].Trim();
        var valor = LeitorCsv.Valor(campos[2], numero);

        int? parcela = null, total = null;
        var sufixo = SufixoDeParcela().Match(descricao);
        if (sufixo.Success)
        {
            parcela = int.Parse(sufixo.Groups[1].Value);
            total = int.Parse(sufixo.Groups[2].Value);
            if (parcela < 1 || parcela > total) throw LeitorCsv.Erro(numero, "parcela inválida");
            descricao = descricao[..sufixo.Index].Trim();
        }

        var tipo = valor >= 0 ? TipoLinhaFatura.Compra
            : descricao.StartsWith("Pagamento recebido", StringComparison.OrdinalIgnoreCase) ? TipoLinhaFatura.Pagamento
            : TipoLinhaFatura.Estorno;

        return new LinhaFatura(numero, data, descricao, Math.Abs(valor), tipo, parcela, total);
    }
}
