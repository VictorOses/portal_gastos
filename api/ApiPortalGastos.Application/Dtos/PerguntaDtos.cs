using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Dtos;

public enum ModoDaPergunta
{
    Total,
    MesMaisAlto,
    /// <summary>1º × 2º semestre de um ano.</summary>
    Semestres,
}

/// <summary>Como a pergunta foi entendida. O front devolve o da pergunta anterior para continuar a conversa.</summary>
/// <param name="Termo">Vazio = todos os gastos.</param>
/// <param name="Continuacao">Aproveitou algo da pergunta anterior.</param>
/// <param name="PeriodoPadrao">A pergunta não dizia o período: valeu o ano atual.</param>
public sealed record FiltrosDaPerguntaDto(
    ModoDaPergunta Modo,
    string De,
    string Ate,
    string Termo = "",
    CategoriaLancamento? Categoria = null,
    Guid? CartaoId = null,
    bool Continuacao = false,
    bool PeriodoPadrao = false);

public sealed record PerguntaRequest(
    [Required(ErrorMessage = "Escreva a sua pergunta.")]
    [StringLength(PerguntaRequest.TamanhoMaximo, ErrorMessage = "A pergunta é longa demais.")]
    string Pergunta,
    FiltrosDaPerguntaDto? Anterior = null)
{
    public const int TamanhoMaximo = 200;
}

/// <param name="Entendida">false = fora do que o app sabe responder; os demais campos vêm nulos.</param>
public sealed record PerguntaRespostaDto(bool Entendida, FiltrosDaPerguntaDto? Filtros = null, BuscaResultadoDto? Resultado = null);

/// <summary>Perguntas feitas hoje por todas as contas. O dia vira junto com a cota do Google.</summary>
public sealed record UsoDePerguntasDto(int Usadas, int Limite);

public sealed record PerguntaDisponivelDto(bool Disponivel, UsoDePerguntasDto Uso);
