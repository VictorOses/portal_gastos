using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Dtos;

public sealed record BuscaMesDto(string Competencia, decimal Total);

/// <param name="Valor">O que conta para o usuário: nos compartilhados só a parte dele; num grupo encontrado
/// só por alguns itens, a soma desses itens.</param>
/// <param name="Itens">Itens do grupo que bateram com a busca (vazio = bateu pela descrição ou pela tag do lançamento).</param>
public sealed record BuscaLancamentoDto(
    Guid Id,
    string Competencia,
    DateOnly Data,
    string Descricao,
    CategoriaLancamento Categoria,
    decimal Valor,
    Guid? CartaoId,
    Guid? TagId,
    IReadOnlyList<string> Itens);

/// <param name="PorMes">Um item por mês do período, inclusive os sem nada encontrado (total zero).</param>
/// <param name="Lancamentos">Do mais recente para o mais antigo.</param>
public sealed record BuscaResultadoDto(
    string Termo,
    string De,
    string Ate,
    decimal Total,
    int Quantidade,
    IReadOnlyList<BuscaMesDto> PorMes,
    IReadOnlyList<BuscaLancamentoDto> Lancamentos);
