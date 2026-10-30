using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="PercentualVariacao">Nulo quando não há base de comparação (sem gastos nos meses anteriores).</param>
/// <param name="Direcao">"alta", "baixa" ou "estavel" (variação menor que 5%).</param>
public sealed record TendenciaDto(decimal GastosAtual, decimal MediaAnterior, decimal? PercentualVariacao, string Direcao);

/// <param name="PercentualVariacao">Nulo quando a média anterior é zero (categoria nova, sem base de comparação).</param>
public sealed record CategoriaVariacaoDto(CategoriaLancamento Categoria, decimal ValorAtual, decimal MediaAnterior, decimal? PercentualVariacao);

/// <param name="TagId">Nulo = lançamentos sem tag.</param>
public sealed record GastoPorTagDto(Guid? TagId, string TagNome, decimal Valor, decimal Percentual);

public sealed record MaiorGastoDto(string Descricao, CategoriaLancamento Categoria, decimal Valor, DateOnly Data);

/// <summary>Só preenchida quando a competência consultada é o mês corrente de verdade.</summary>
public sealed record ProjecaoMesDto(int DiasPassados, int DiasNoMes, decimal GastosAteAgora, decimal GastosProjetados, decimal SaldoProjetado);

public sealed record MesCategoriaDto(string Competencia, decimal Fixos, decimal Cartao, decimal Pix, decimal Extras, decimal Compartilhados);

/// <param name="MesesComparados">Quantos meses anteriores entraram na média (pode ser menor que o pedido, perto do início do histórico).</param>
public sealed record InsightsDto(
    int MesesComparados,
    TendenciaDto? Tendencia,
    IReadOnlyList<CategoriaVariacaoDto> CategoriasVariacao,
    IReadOnlyList<GastoPorTagDto> GastosPorTag,
    IReadOnlyList<MaiorGastoDto> MaioresGastos,
    ProjecaoMesDto? Projecao,
    IReadOnlyList<MesCategoriaDto> EvolucaoPorCategoria);
