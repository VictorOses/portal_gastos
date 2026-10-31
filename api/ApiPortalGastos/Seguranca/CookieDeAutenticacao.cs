namespace ApiPortalGastos.Seguranca;

/// <summary>
/// O token JWT fica num cookie httpOnly (inacessível por JavaScript, protegendo contra roubo via XSS)
/// em vez de ser devolvido no corpo da resposta para o front guardar no localStorage.
/// </summary>
public static class CookieDeAutenticacao
{
    public const string Nome = "portal_gastos_token";

    /// <summary>
    /// Em produção o front e a API ficam em domínios diferentes (ex.: Render), então o cookie precisa de
    /// SameSite=None + Secure para atravessar domínios. Em desenvolvimento o front usa o proxy do Vite
    /// (mesma origem do ponto de vista do navegador), então Lax + sem Secure (HTTP local) funciona.
    /// </summary>
    public static CookieOptions Opcoes(IWebHostEnvironment ambiente, DateTimeOffset expiraEm) => new()
    {
        HttpOnly = true,
        Secure = !ambiente.IsDevelopment(),
        SameSite = ambiente.IsDevelopment() ? SameSiteMode.Lax : SameSiteMode.None,
        Expires = expiraEm,
        Path = "/",
    };
}
