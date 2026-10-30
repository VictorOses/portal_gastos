using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Categoria que o usuário escondeu: a partir da competência <see cref="APartirDe"/>, os lançamentos dela
/// continuam salvos, mas não contam nos totais, no saldo nem no uso dos cartões. Meses anteriores não mudam.
/// </summary>
public class CategoriaOculta
{
    // EF Core
    private CategoriaOculta() { }

    public CategoriaOculta(Guid usuarioId, CategoriaLancamento categoria, string aPartirDe)
    {
        if (!System.Enum.IsDefined(categoria)) throw new RegraDeNegocioException("Categoria inválida.");
        UsuarioId = usuarioId;
        Categoria = categoria;
        APartirDe = Competencia.Validar(aPartirDe);
    }

    public Guid UsuarioId { get; private set; }
    public CategoriaLancamento Categoria { get; private set; }
    /// <summary>Primeiro mês (yyyy-MM) em que a categoria deixa de contar.</summary>
    public string APartirDe { get; private set; } = null!;

    public void AlterarInicio(string aPartirDe) => APartirDe = Competencia.Validar(aPartirDe);

    public bool ValeEm(string competencia) => string.CompareOrdinal(competencia, APartirDe) >= 0;
}
