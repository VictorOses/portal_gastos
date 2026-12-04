namespace ApiPortalGastos.Application.Abstracoes;

/// <summary>Texto de um PDF em linhas, em duas formas de leitura da página.</summary>
/// <param name="Inteiras">Cada linha atravessa a página toda (faturas em uma coluna).</param>
/// <param name="PorColuna">Toda a metade esquerda de cada página e depois a direita (faturas em duas colunas).</param>
public sealed record TextoDePdf(IReadOnlyList<string> Inteiras, IReadOnlyList<string> PorColuna);

/// <summary>Extrai o texto de um PDF. A implementação fica na infraestrutura, junto com a biblioteca.</summary>
public interface IExtratorDePdf
{
    TextoDePdf Extrair(byte[] pdf);
}
