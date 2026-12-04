using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="Ignorar">Verdadeiro: a descrição passa a ser ignorada; o vínculo anterior, se houver, é mantido.</param>
public sealed record ApelidoRequest(
    [Required(ErrorMessage = "Informe a descrição que vem na fatura.")]
    [StringLength(ApelidoDeLoja.DescricaoTamanhoMaximo, ErrorMessage = "A descrição é longa demais.")]
    string Descricao,
    [StringLength(ApelidoDeLoja.DescricaoTamanhoMaximo, ErrorMessage = "O nome é longo demais.")]
    string? NomeNoApp = null,
    CategoriaLancamento? Categoria = null,
    Guid? TagId = null,
    bool Ignorar = false);

/// <param name="Id">Nulo quando o vínculo vale só para a conferência atual.</param>
public sealed record ApelidoDto(
    Guid? Id, string Descricao, string? NomeNoApp, CategoriaLancamento? Categoria, Guid? TagId, bool Ignorar)
{
    public static ApelidoDto De(ApelidoDeLoja a) => new(a.Id, a.Descricao, a.NomeNoApp, a.Categoria, a.TagId, a.Ignorar);
}

/// <summary>Vínculo válido só para uma conferência (o usuário não pediu para lembrar).</summary>
public sealed record VinculoTemporarioRequest(
    [Required] [StringLength(ApelidoDeLoja.DescricaoTamanhoMaximo)] string Descricao,
    [Required] [StringLength(ApelidoDeLoja.DescricaoTamanhoMaximo)] string NomeNoApp);
