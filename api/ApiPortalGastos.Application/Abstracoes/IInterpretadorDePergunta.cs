using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Abstracoes;

/// <summary>O que a IA entendeu de uma pergunta. São só filtros: nenhum valor vem daqui.</summary>
/// <param name="Entendida">false = a pergunta não é sobre gastos já feitos.</param>
/// <param name="Modo">null = a pergunta não disse (vale o total, ou o da pergunta anterior).</param>
/// <param name="Termo">O que procurar nos lançamentos; vazio = todos os gastos.</param>
/// <param name="Cartao">Nome de cartão como a pessoa escreveu; vazio = não citou.</param>
/// <param name="De">Primeiro mês (yyyy-MM); null = a pergunta não disse o período.</param>
/// <param name="AnoDefinido">O ano foi dito ou decorre da data de hoje ("mês passado"). false = pode valer o ano da pergunta anterior.</param>
/// <param name="Continuacao">Só faz sentido junto com a pergunta anterior ("E só no 2º semestre?").</param>
public sealed record LeituraDaPergunta(
    bool Entendida,
    ModoDaPergunta? Modo = null,
    string Termo = "",
    CategoriaLancamento? Categoria = null,
    string Cartao = "",
    string? De = null,
    string? Ate = null,
    bool AnoDefinido = false,
    bool Continuacao = false);

/// <summary>
/// Transforma uma pergunta em filtros. Quem implementa só pode enviar para fora o que recebe aqui:
/// a pergunta, a data de hoje e os nomes das tags. Nunca lançamentos, valores ou cartões.
/// </summary>
public interface IInterpretadorDePergunta
{
    /// <summary>false = sem chave configurada; o recurso fica escondido no app.</summary>
    bool Disponivel { get; }

    Task<LeituraDaPergunta> LerAsync(string pergunta, DateOnly hoje, IReadOnlyList<string> tags, CancellationToken ct);
}
