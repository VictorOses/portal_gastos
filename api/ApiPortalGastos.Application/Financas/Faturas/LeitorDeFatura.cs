using System.Globalization;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>Fatura lida de um arquivo, com o banco identificado.</summary>
/// <param name="LeituraGenerica">PDF sem leitor próprio: o resultado precisa ser conferido.</param>
public sealed record FaturaLida(string Banco, IReadOnlyList<LinhaFatura> Linhas, bool LeituraGenerica = false);

/// <summary>Identifica o banco pelo conteúdo do arquivo e usa o leitor dele (o cartão não precisa informar o banco).</summary>
public static class LeitorDeFatura
{
    /// <summary>
    /// Usa o leitor do banco quando existe; senão, a leitura genérica, conferida pelo total: o impresso no PDF
    /// (Nubank e C6) ou o informado pelo usuário.
    /// </summary>
    public static FaturaLida LerPdf(TextoDePdf texto, string competencia, decimal? totalInformado)
    {
        if (LeitorPdfSantander.Reconhece(texto.PorColuna))
        {
            return new FaturaLida("Santander", LeitorPdfSantander.Ler(texto.PorColuna, competencia));
        }

        // Não se sabe se o PDF tem uma ou duas colunas: vale a leitura que chega mais perto do total informado
        var leituras = new[] { texto.Inteiras, texto.PorColuna }
            .Select(linhas => LeitorPdfGenerico.Ler(linhas, competencia))
            .Where(linhas => linhas.Any(l => l.Tipo == TipoLinhaFatura.Compra))
            .ToList();
        if (leituras.Count == 0)
        {
            throw new RegraDeNegocioException("Não encontrei compras nesse PDF. Se ele for uma imagem (sem texto selecionável), não dá para ler.");
        }
        var impresso = TotalImpressoNoPdf.Procurar(texto);
        if (totalInformado is null && impresso is { Total: { } noPdf })
        {
            // Só dispensa o total digitado quando a soma das linhas é exatamente a que o banco imprimiu
            if (leituras.FirstOrDefault(linhas => Liquido(linhas) == noPdf) is { } conferida)
            {
                return new FaturaLida(impresso.Banco, conferida);
            }
            throw new RegraDeNegocioException(string.Format(CultureInfo.GetCultureInfo("pt-BR"),
                "As compras lidas não somam o total da fatura ({0:C}). Informe o total que o banco mostra para conferir a diferença.", noPdf));
        }
        if (totalInformado is not { } total)
        {
            throw new RegraDeNegocioException("Não consegui ler o total dessa fatura. Informe o total que o banco mostra para usar a leitura genérica.");
        }

        var melhor = leituras
            .OrderBy(linhas => Math.Abs(Liquido(linhas) - total))
            .ThenByDescending(linhas => linhas.Count)
            .First();
        return new FaturaLida(impresso?.Banco ?? "PDF", melhor, LeituraGenerica: true);

        static decimal Liquido(IReadOnlyList<LinhaFatura> linhas) =>
            linhas.Sum(l => l.Tipo == TipoLinhaFatura.Compra ? l.Valor : l.Tipo == TipoLinhaFatura.Estorno ? -l.Valor : 0);
    }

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
