using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Dtos;

/// <summary>Linha da tela Usuários (nunca inclui o hash da senha).</summary>
public sealed record UsuarioAdminDto(Guid Id, string Nome, string Email, bool Administrador, DateTime CriadoEm)
{
    public static UsuarioAdminDto De(Usuario u, bool administrador) => new(u.Id, u.Nome, u.Email, administrador, u.CriadoEm);
}

/// <summary>Senha temporária: só existe nesta resposta (no banco fica apenas o hash).</summary>
public sealed record SenhaTemporariaDto(string Senha);
