using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Dtos;

public sealed record RegistrarRequest(
    [Required(ErrorMessage = "Informe seu nome.")] string Nome,
    [Required(ErrorMessage = "Informe seu e-mail.")] string Email,
    [Required(ErrorMessage = "Informe uma senha.")]
    [StringLength(100, MinimumLength = 6, ErrorMessage = "A senha deve ter entre 6 e 100 caracteres.")]
    string Senha,
    // Só vale quando quem cria já é administrador (UsuarioAdminService)
    bool Administrador = false);

public sealed record LoginRequest(
    [Required(ErrorMessage = "Informe seu e-mail.")] string Email,
    [Required(ErrorMessage = "Informe sua senha.")] string Senha);

/// <summary>Administrador: já considera a lista Admin:Emails quando montado pelo controller.</summary>
public sealed record UsuarioDto(Guid Id, string Nome, string Email, bool Administrador = false)
{
    public static UsuarioDto De(Usuario u) => new(u.Id, u.Nome, u.Email, u.Administrador);
}

public sealed record AuthResponse(string Token, DateTime ExpiraEm, UsuarioDto Usuario);

/// <summary>Devolvida ao front: sem o token (ele vai num cookie httpOnly, nunca no corpo da resposta).</summary>
public sealed record SessaoDto(DateTime ExpiraEm, UsuarioDto Usuario);

public sealed record AlterarSenhaRequest(
    [Required(ErrorMessage = "Informe sua senha atual.")] string SenhaAtual,
    [Required(ErrorMessage = "Informe a nova senha.")]
    [StringLength(100, MinimumLength = 8, ErrorMessage = "A nova senha deve ter pelo menos 8 caracteres.")]
    string NovaSenha);
