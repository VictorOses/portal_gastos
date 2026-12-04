using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Memória da conciliação: como uma descrição que vem na fatura se chama no app, ou que ela deve ser sempre ignorada.
/// Vale para todos os cartões do usuário. Nunca altera lançamentos.
/// </summary>
public partial class ApelidoDeLoja : EntityBase
{
    public const int DescricaoTamanhoMaximo = 120;

    [GeneratedRegex(@"[\d*#]+")]
    private static partial Regex NumerosESinais();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();

    // EF Core
    private ApelidoDeLoja() { }

    public ApelidoDeLoja(Guid usuarioId, string descricao)
    {
        UsuarioId = usuarioId;
        Descricao = Limpar(descricao, "Informe a descrição que vem na fatura.");
        Chave = GerarChave(Descricao);
    }

    public Guid UsuarioId { get; private set; }
    /// <summary>Descrição normalizada, usada para reconhecer a mesma loja ("METRO*1" e "Metro*2").</summary>
    public string Chave { get; private set; } = null!;
    /// <summary>Descrição como veio na fatura, para o usuário reconhecer o vínculo.</summary>
    public string Descricao { get; private set; } = null!;
    public string? NomeNoApp { get; private set; }
    /// <summary>Categoria e tag sugeridas ao incluir a compra.</summary>
    public CategoriaLancamento? Categoria { get; private set; }
    public Guid? TagId { get; private set; }
    public bool Ignorar { get; private set; }

    public void Vincular(string nomeNoApp, CategoriaLancamento? categoria, Guid? tagId)
    {
        NomeNoApp = Limpar(nomeNoApp, "Informe o nome usado no app.");
        if (categoria is { } c && !System.Enum.IsDefined(c)) throw new RegraDeNegocioException("Categoria inválida.");
        Categoria = categoria;
        TagId = tagId;
        Ignorar = false;
    }

    /// <summary>Mantém o vínculo anterior, para voltar a valer se o usuário deixar de ignorar.</summary>
    public void IgnorarSempre() => Ignorar = true;

    /// <summary>Sem acentos, números, "*" e "#": o banco costuma variar esses trechos.</summary>
    public static string GerarChave(string descricao)
    {
        var semAcentos = new string((descricao ?? string.Empty).Normalize(NormalizationForm.FormD)
            .Where(ch => CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
            .ToArray()).ToLowerInvariant().Trim();
        var chave = Espacos().Replace(NumerosESinais().Replace(semAcentos, " "), " ").Trim();
        return chave.Length > 0 ? chave : semAcentos;
    }

    private static string Limpar(string texto, string mensagemSeVazio)
    {
        var limpo = (texto ?? string.Empty).Trim();
        if (limpo.Length == 0) throw new RegraDeNegocioException(mensagemSeVazio);
        if (limpo.Length > DescricaoTamanhoMaximo) throw new RegraDeNegocioException($"A descrição deve ter até {DescricaoTamanhoMaximo} caracteres.");
        return limpo;
    }
}
