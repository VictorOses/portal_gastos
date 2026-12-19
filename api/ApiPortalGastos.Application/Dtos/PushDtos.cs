using System.ComponentModel.DataAnnotations;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="Endpoint">URL da inscrição push do navegador.</param>
/// <param name="ChaveP256dh">Chave pública da inscrição (criptografia do payload).</param>
/// <param name="ChaveAuth">Segredo de autenticação da inscrição.</param>
public sealed record InscricaoPushRequest(
    [Required(ErrorMessage = "Informe o endpoint da inscrição.")]
    string Endpoint,
    [Required(ErrorMessage = "Informe a chave p256dh da inscrição.")]
    string ChaveP256dh,
    [Required(ErrorMessage = "Informe a chave auth da inscrição.")]
    string ChaveAuth);

/// <param name="ChavePublica">Chave pública VAPID a usar ao assinar a inscrição; null quando o servidor não tem push configurado.</param>
public sealed record ChavePublicaPushDto(string? ChavePublica);
