using System.Text.RegularExpressions;

namespace ApiPortalGastos.Domain;

/// <summary>
/// Onde o iPhone estava na hora da compra, como o atalho manda: uma informação por linha (rua e número, bairro, cidade).
/// É só um complemento: um texto estranho nunca pode impedir o aviso ou o lançamento, então aqui nada gera erro.
/// </summary>
public static partial class LocalDaCompra
{
    public const int TamanhoMaximo = 200;

    private static readonly char[] QuebrasDeLinha = ['\r', '\n', '\u2028'];

    [GeneratedRegex(@"\s*\b\d{5}-?\d{3}\b")]
    private static partial Regex Cep();

    /// <summary>Tira o CEP e o país, que não aparecem na tela. Nulo = sem local.</summary>
    public static string? Limpar(string? texto)
    {
        var linhas = (texto ?? string.Empty)
            .Split(QuebrasDeLinha, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(linha => Cep().Replace(linha, string.Empty).Trim(' ', ','))
            .Where(linha => linha.Length > 0
                && !linha.Equals("Brasil", StringComparison.OrdinalIgnoreCase)
                && !linha.Equals("Brazil", StringComparison.OrdinalIgnoreCase));
        var local = string.Join('\n', linhas);
        if (local.Length > TamanhoMaximo) local = local[..TamanhoMaximo].TrimEnd();
        return local.Length == 0 ? null : local;
    }
}
