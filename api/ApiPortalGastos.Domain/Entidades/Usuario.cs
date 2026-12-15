using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

public class Usuario : EntityBase
{
    public const int NomeTamanhoMaximo = 100;
    public const int EmailTamanhoMaximo = 160;

    // EF Core
    private Usuario() { }

    public Usuario(string nome, string email, string senhaHash, bool administrador = false)
    {
        Nome = ValidarNome(nome);
        Email = NormalizarEmail(email);
        SenhaHash = senhaHash;
        Administrador = administrador;
    }

    public string Nome { get; private set; } = null!;
    public string Email { get; private set; } = null!;
    public string SenhaHash { get; private set; } = null!;

    /// <summary>Pode abrir a tela Usuários. Os e-mails de Admin:Emails também valem como administradores.</summary>
    public bool Administrador { get; private set; }

    public void DefinirSenhaHash(string senhaHash)
    {
        if (string.IsNullOrWhiteSpace(senhaHash)) throw new RegraDeNegocioException("Senha inválida.");
        SenhaHash = senhaHash;
    }

    public static string NormalizarEmail(string email)
    {
        var normalizado = (email ?? string.Empty).Trim().ToLowerInvariant();
        if (normalizado.Length == 0 || normalizado.Length > EmailTamanhoMaximo || !normalizado.Contains('@'))
        {
            throw new RegraDeNegocioException("Informe um e-mail válido.");
        }
        return normalizado;
    }

    private static string ValidarNome(string nome)
    {
        var limpo = (nome ?? string.Empty).Trim();
        if (limpo.Length == 0) throw new RegraDeNegocioException("Informe seu nome.");
        if (limpo.Length > NomeTamanhoMaximo) throw new RegraDeNegocioException($"O nome deve ter até {NomeTamanhoMaximo} caracteres.");
        return limpo;
    }
}
