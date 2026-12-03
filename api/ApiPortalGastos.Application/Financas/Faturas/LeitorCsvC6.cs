namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>
/// Fatura do cartão C6 em CSV (separado por ";"). Nome e final do cartão são ignorados de propósito:
/// não são necessários para conferir e são dados pessoais.
/// </summary>
public static class LeitorCsvC6
{
    private static readonly string[] Cabecalho =
    [
        "Data de Compra", "Nome no Cartão", "Final do Cartão", "Categoria", "Descrição", "Parcela",
        "Valor (em US$)", "Cotação (em R$)", "Valor (em R$)",
    ];

    public static IReadOnlyList<LinhaFatura> Ler(string conteudo) =>
        LeitorCsv.Ler(conteudo, ';', Cabecalho, "C6").Select(l => Converter(l.Numero, l.Campos)).ToList();

    private static LinhaFatura Converter(int numero, string[] campos)
    {
        var data = LeitorCsv.Data(campos[0], numero, "dd/MM/yyyy");
        var descricao = campos[4].Trim();
        var valor = LeitorCsv.Valor(campos[8], numero);
        var (parcela, total) = Parcela(campos[5].Trim(), numero);

        var tipo = valor >= 0 ? TipoLinhaFatura.Compra
            : descricao.Contains("Pagamento", StringComparison.OrdinalIgnoreCase) ? TipoLinhaFatura.Pagamento
            : TipoLinhaFatura.Estorno;

        return new LinhaFatura(numero, data, descricao, Math.Abs(valor), tipo, parcela, total);
    }

    /// <summary>"4/6" ou "Única".</summary>
    private static (int? Atual, int? Total) Parcela(string texto, int numero)
    {
        if (texto.Equals("Única", StringComparison.OrdinalIgnoreCase)) return (null, null);

        var partes = texto.Split('/');
        if (partes.Length == 2 && int.TryParse(partes[0], out var atual) && int.TryParse(partes[1], out var total)
            && atual >= 1 && atual <= total)
        {
            return (atual, total);
        }
        throw LeitorCsv.Erro(numero, "parcela inválida");
    }
}
