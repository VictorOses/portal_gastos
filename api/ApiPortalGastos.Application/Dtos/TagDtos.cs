using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Dtos;

public sealed record TagRequest([Required(ErrorMessage = "Informe o nome da tag.")] string Nome);

/// <summary>Uma descrição já usada e a tag que ela recebeu: base da sugestão de tag no formulário.</summary>
public sealed record TagUsadaDto(string Descricao, Guid TagId);

/// <param name="Ativa">false = tag excluída (só aparece nos lançamentos antigos, não pode ser escolhida).</param>
public sealed record TagDto(Guid Id, string Nome, bool Ativa)
{
    public static TagDto De(Tag t) => new(t.Id, t.Nome, t.Ativa);
}
