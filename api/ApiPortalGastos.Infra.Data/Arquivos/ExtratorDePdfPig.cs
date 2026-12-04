using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Excecoes;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Exceptions;

namespace ApiPortalGastos.Infra.Data.Arquivos;

/// <summary>Leitura de PDF com o PdfPig. O arquivo é lido na memória e não é gravado.</summary>
public sealed class ExtratorDePdfPig : IExtratorDePdf
{
    private const int PaginasMaximas = 30;
    /// <summary>Palavras cuja base difere menos que isso (em pontos) estão na mesma linha.</summary>
    private const double ToleranciaDaLinha = 2.5;

    public TextoDePdf Extrair(byte[] pdf)
    {
        try
        {
            using var documento = PdfDocument.Open(pdf);
            if (documento.NumberOfPages > PaginasMaximas)
            {
                throw new RegraDeNegocioException("O PDF tem páginas demais para uma fatura.");
            }

            var inteiras = new List<string>();
            var porColuna = new List<string>();
            foreach (var pagina in documento.GetPages())
            {
                var meio = pagina.Width / 2;
                var palavras = pagina.GetWords().ToList();
                inteiras.AddRange(Linhas(palavras));
                porColuna.AddRange(Linhas(palavras.Where(p => p.BoundingBox.Left < meio)));
                porColuna.AddRange(Linhas(palavras.Where(p => p.BoundingBox.Left >= meio)));
            }
            return new TextoDePdf(inteiras, porColuna);
        }
        catch (PdfDocumentEncryptedException)
        {
            throw new RegraDeNegocioException("O PDF está protegido por senha. Salve uma cópia sem senha e envie de novo.");
        }
        catch (Exception e) when (e is not RegraDeNegocioException)
        {
            throw new RegraDeNegocioException("Não foi possível ler o PDF. Confira se o arquivo é a fatura baixada do banco.");
        }
    }

    private static IEnumerable<string> Linhas(IEnumerable<Word> palavras)
    {
        var linha = new List<Word>();
        double? baseDaLinha = null;
        foreach (var palavra in palavras.OrderByDescending(p => p.BoundingBox.Bottom))
        {
            if (baseDaLinha - palavra.BoundingBox.Bottom > ToleranciaDaLinha)
            {
                yield return Texto(linha);
                linha.Clear();
            }
            if (linha.Count == 0) baseDaLinha = palavra.BoundingBox.Bottom;
            linha.Add(palavra);
        }
        if (linha.Count > 0) yield return Texto(linha);
    }

    private static string Texto(IEnumerable<Word> palavras) =>
        string.Join(' ', palavras.OrderBy(p => p.BoundingBox.Left).Select(p => p.Text));
}
