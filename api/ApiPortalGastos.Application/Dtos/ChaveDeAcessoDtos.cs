using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="Senha">Dispensada logo depois de entrar.</param>
public sealed record PrepararChaveDeAcessoRequest(string? Senha = null);

/// <param name="Id">Devolver junto com a resposta do aparelho.</param>
/// <param name="Opcoes">Pedido no formato WebAuthn, para o navegador repassar ao aparelho.</param>
public sealed record PedidoDeChaveDeAcessoDto(string Id, JsonElement Opcoes);

/// <param name="Resposta">O que o aparelho devolveu, no formato JSON do WebAuthn.</param>
public sealed record CriarChaveDeAcessoRequest(
    [Required(ErrorMessage = "Pedido de chave de acesso não informado.")] string Id,
    JsonElement Resposta,
    string? Aparelho = null);

/// <param name="Resposta">O que o aparelho devolveu, no formato JSON do WebAuthn.</param>
public sealed record EntrarComChaveDeAcessoRequest(
    [Required(ErrorMessage = "Pedido de chave de acesso não informado.")] string Id,
    JsonElement Resposta);

/// <param name="Credencial">Identificador da chave no aparelho: serve para o front saber qual é a deste aparelho.</param>
public sealed record ChaveDeAcessoDto(Guid Id, string Credencial, string Aparelho, DateTime CriadaEm, DateTime? UltimoUsoEm)
{
    public static ChaveDeAcessoDto De(ChaveDeAcesso c) => new(c.Id, c.Credencial, c.Aparelho, c.CriadoEm, c.UltimoUsoEm);
}
