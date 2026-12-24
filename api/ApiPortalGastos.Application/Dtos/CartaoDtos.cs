using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="Identificacoes">Finais ou nomes que o banco usa nos avisos. Omitido = não altera; lista vazia apaga todas.</param>
public sealed record CartaoRequest(
    [Required(ErrorMessage = "Informe o nome do cartão.")] string Nome,
    [Range(0, 9_999_999_999, ErrorMessage = "Informe um limite válido.")] decimal Limite,
    [Range(1, 31, ErrorMessage = "O dia de fechamento deve estar entre 1 e 31.")] int DiaFechamento,
    IReadOnlyList<string>? Identificacoes = null);

public sealed record IdentificarCartaoRequest(
    [Required(ErrorMessage = "Informe o final ou o nome do cartão.")] string Identificacao);

public sealed record CartaoDto(Guid Id, string Nome, decimal Limite, int DiaFechamento)
{
    /// <summary>Finais ou nomes que o banco usa nos avisos de compra.</summary>
    public IReadOnlyList<string> Identificacoes { get; init; } = [];

    public static CartaoDto De(Cartao c, IEnumerable<IdentificacaoDeCartao> identificacoes)
    {
        var textos = identificacoes.Where(i => i.CartaoId == c.Id).OrderBy(i => i.CriadoEm).Select(i => i.Texto).ToArray();
        var dto = new CartaoDto(c.Id, c.Nome, c.Limite, c.DiaFechamento);
        return textos.Length == 0 ? dto : dto with { Identificacoes = textos };
    }
}
