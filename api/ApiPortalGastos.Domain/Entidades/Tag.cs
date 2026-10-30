using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>Marcador criado pelo usuário para classificar as compras (ex.: Mercado, Transporte). Cada lançamento tem no máximo uma.</summary>
public class Tag : EntityBase
{
    public const int NomeTamanhoMaximo = 30;

    /// <summary>Tags com que toda conta nova começa (o usuário pode renomear ou excluir).</summary>
    public static readonly IReadOnlyList<string> Sugestoes =
        ["Mercado", "Alimentação", "Transporte", "Casa", "Saúde", "Lazer", "Educação", "Assinaturas"];

    // EF Core
    private Tag() { }

    public Tag(Guid usuarioId, string nome)
    {
        UsuarioId = usuarioId;
        Ativa = true;
        Renomear(nome);
    }

    public Guid UsuarioId { get; private set; }
    public string Nome { get; private set; } = null!;
    /// <summary>Tag excluída vira inativa, para os lançamentos antigos continuarem mostrando o nome.</summary>
    public bool Ativa { get; private set; }

    public void Renomear(string nome)
    {
        var limpo = (nome ?? string.Empty).Trim();
        if (limpo.Length == 0) throw new RegraDeNegocioException("Informe o nome da tag.");
        if (limpo.Length > NomeTamanhoMaximo) throw new RegraDeNegocioException($"O nome da tag deve ter até {NomeTamanhoMaximo} caracteres.");
        Nome = limpo;
    }

    public void Ativar() => Ativa = true;

    public void Inativar() => Ativa = false;
}
