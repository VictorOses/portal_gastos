using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Application.Financas.Faturas;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="Competencia">Mês em que a fatura é paga ("yyyy-MM"); o mês anterior também é consultado.</param>
/// <param name="Conteudo">Texto do arquivo CSV. Envie este ou o PDF.</param>
/// <param name="TotalInformado">Opcional: total que o banco mostra, para conferir se a leitura está completa.</param>
/// <param name="Pdf">Arquivo PDF em Base64. Envie este ou o conteúdo do CSV.</param>
/// <param name="VinculosDaConferencia">Vínculos que valem só para esta conferência.</param>
public sealed record AnalisarFaturaRequest(
    [Required(ErrorMessage = "Escolha o cartão da fatura.")] Guid? CartaoId,
    [Required(ErrorMessage = "Informe o mês da fatura.")] string Competencia,
    [StringLength(AnalisarFaturaRequest.ConteudoTamanhoMaximo, ErrorMessage = "O arquivo da fatura é grande demais.")]
    string? Conteudo = null,
    decimal? TotalInformado = null,
    [StringLength(AnalisarFaturaRequest.PdfTamanhoMaximo, ErrorMessage = "O PDF da fatura é grande demais (máximo de 2 MB).")]
    string? Pdf = null,
    [MaxLength(AnalisarFaturaRequest.VinculosMaximo, ErrorMessage = "Há vínculos demais nesta conferência.")]
    IReadOnlyList<VinculoTemporarioRequest>? VinculosDaConferencia = null)
{
    public const int VinculosMaximo = 100;
    public const int ConteudoTamanhoMaximo = 300_000;
    /// <summary>Em caracteres Base64: cerca de 2 MB de arquivo.</summary>
    public const int PdfTamanhoMaximo = 2_800_000;
}

/// <param name="TotalLiquido">Compras menos estornos, sem pagamentos.</param>
/// <param name="Pendente">Soma das compras sem nenhum candidato no app.</param>
/// <param name="SaldoDoMes">Saldo do mês como está hoje.</param>
/// <param name="FaltaNosGrupos">Quanto a fatura excede o app nos agrupamentos com total diferente.</param>
/// <param name="SaldoComPendentes">Saldo se os pendentes e o que falta nos grupos forem anotados pelo valor cheio.</param>
/// <param name="Diferenca">TotalLiquido − TotalInformado (zero = bateu); nulo se o total não foi informado.</param>
public sealed record ResumoFaturaDto(
    decimal TotalCompras,
    decimal TotalEstornos,
    decimal TotalLiquido,
    decimal Encontrado,
    decimal Possivel,
    decimal Pendente,
    decimal FaltaNosGrupos,
    int PagamentosIgnorados,
    decimal SaldoDoMes,
    decimal SaldoComPendentes,
    decimal? TotalInformado,
    decimal? Diferenca);

public sealed record CompraFaturaDto(
    int Linha,
    DateOnly Data,
    string Descricao,
    decimal Valor,
    int? ParcelaAtual,
    int? TotalParcelas,
    SituacaoConciliacao Situacao,
    string? Motivo,
    ReferenciaApp? Correspondente,
    ApelidoDto? Vinculo)
{
    public static CompraFaturaDto De(LinhaConciliada c, ApelidoDto? vinculo) => new(
        c.Linha.Numero, c.Linha.Data, c.Linha.Descricao, c.Linha.Valor, c.Linha.ParcelaAtual, c.Linha.TotalParcelas,
        c.Situacao, c.Motivo, c.Correspondente, vinculo);
}

/// <param name="LinhaDaCompra">Compra relacionada. Se o tipo for Anulacao, ela não aparece na lista de compras.</param>
public sealed record EstornoFaturaDto(
    int Linha,
    DateOnly Data,
    string Descricao,
    decimal Valor,
    TipoEstorno Tipo,
    int? LinhaDaCompra,
    string? DescricaoDaCompra,
    decimal? ValorDaCompra,
    decimal Sobra)
{
    public static EstornoFaturaDto De(EstornoAnalisado e) => new(
        e.Estorno.Numero, e.Estorno.Data, e.Estorno.Descricao, e.Estorno.Valor, e.Tipo,
        e.Compra?.Numero, e.Compra?.Descricao, e.Compra?.Valor, e.Sobra);
}

public sealed record AnaliseFaturaDto(
    string Banco,
    Guid CartaoId,
    string Competencia,
    ResumoFaturaDto Resumo,
    IReadOnlyList<CompraFaturaDto> Compras,
    IReadOnlyList<EstornoFaturaDto> Estornos,
    IReadOnlyList<GrupoConciliado> Grupos,
    IReadOnlyList<SoNoApp> SoNoApp,
    bool LeituraGenerica);
