using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Dtos;

public sealed record CartaoRequest(
    [Required(ErrorMessage = "Informe o nome do cartão.")] string Nome,
    [Range(0, 9_999_999_999, ErrorMessage = "Informe um limite válido.")] decimal Limite,
    [Range(1, 31, ErrorMessage = "O dia de fechamento deve estar entre 1 e 31.")] int DiaFechamento);

public sealed record CartaoDto(Guid Id, string Nome, decimal Limite, int DiaFechamento)
{
    public static CartaoDto De(Cartao c) => new(c.Id, c.Nome, c.Limite, c.DiaFechamento);
}
