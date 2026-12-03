using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>Fatura lida de um arquivo, com o banco identificado.</summary>
public sealed record FaturaLida(string Banco, IReadOnlyList<LinhaFatura> Linhas);

/// <summary>Identifica o banco pelo cabeçalho do CSV e usa o leitor dele (o cartão não precisa informar o banco).</summary>
public static class LeitorDeFatura
{
    public static FaturaLida Ler(string conteudo)
    {
        var cabecalho = (conteudo ?? string.Empty).TrimStart('﻿').ReplaceLineEndings("\n").Split('\n')[0]
            .Replace("\"", string.Empty).Trim();

        if (cabecalho.StartsWith("date,", StringComparison.OrdinalIgnoreCase))
        {
            return new FaturaLida("Nubank", LeitorCsvNubank.Ler(conteudo!));
        }
        if (cabecalho.StartsWith("Data de Compra;", StringComparison.OrdinalIgnoreCase))
        {
            return new FaturaLida("C6", LeitorCsvC6.Ler(conteudo!));
        }
        throw new RegraDeNegocioException(
            "Formato de fatura não reconhecido. Envie o arquivo CSV exportado pelo Nubank ou pelo C6, sem alterar o cabeçalho.");
    }
}
