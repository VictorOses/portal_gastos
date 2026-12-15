namespace ApiPortalGastos.Application.Abstracoes;

/// <summary>
/// E-mails que são administradores por configuração (<c>Admin:Emails</c>, separados por vírgula ou ponto e vírgula).
/// Servem de ponto de partida: valem mesmo sem o campo Administrador no banco.
/// </summary>
public sealed class AdministradoresConfig
{
    private readonly HashSet<string> _emails;

    public AdministradoresConfig(string? emails)
    {
        _emails = (emails ?? string.Empty)
            .Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(e => e.ToLowerInvariant())
            .ToHashSet();
    }

    /// <summary>Administrador pelo campo do usuário ou pela lista da configuração.</summary>
    public bool EhAdministrador(string email, bool marcadoNoBanco) =>
        marcadoNoBanco || _emails.Contains((email ?? string.Empty).Trim().ToLowerInvariant());
}
