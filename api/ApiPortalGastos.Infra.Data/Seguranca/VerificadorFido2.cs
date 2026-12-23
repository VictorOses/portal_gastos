using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Entidades;
using Fido2NetLib;
using Fido2NetLib.Objects;
using Fido2NetLib.Serialization;
using Microsoft.Extensions.Logging;

namespace ApiPortalGastos.Infra.Data.Seguranca;

/// <summary>WebAuthn com a biblioteca Fido2: ela confere desafio, origem, domínio, assinatura e se houve biometria ou PIN.</summary>
public sealed class VerificadorFido2(ChaveDeAcessoConfig config, ILogger<VerificadorFido2> logger) : IVerificadorDeChaveDeAcesso
{
    private readonly Fido2 _fido2 = new(new Fido2Configuration
    {
        RPID = config.Dominio,
        RPName = "Portal de Gastos",
        Origins = config.Origens,
        Timeout = 120_000,
    });

    public string PedirCriacao(Usuario usuario, IEnumerable<string> existentes) =>
        _fido2.RequestNewCredential(new RequestNewCredentialParams
        {
            User = new Fido2User { Id = usuario.Id.ToByteArray(), Name = usuario.Email, DisplayName = usuario.Nome },
            ExcludeCredentials = existentes.Select(c => new PublicKeyCredentialDescriptor(DeBase64Url(c))).ToList(),
            AuthenticatorSelection = new AuthenticatorSelection
            {
                // A do próprio aparelho, guardada nele (dá para entrar sem dizer o e-mail) e sempre com biometria ou PIN
                AuthenticatorAttachment = AuthenticatorAttachment.Platform,
                ResidentKey = ResidentKeyRequirement.Required,
                UserVerification = UserVerificationRequirement.Required,
            },
            // Não pede ao aparelho para se identificar (marca e modelo)
            AttestationPreference = AttestationConveyancePreference.None,
        }).ToJson();

    public string PedirEntrada() =>
        _fido2.GetAssertionOptions(new GetAssertionOptionsParams { UserVerification = UserVerificationRequirement.Required }).ToJson();

    public Task<ChaveCriada?> ConferirCriacaoAsync(string pedido, JsonElement resposta, CancellationToken ct) =>
        ConferirAsync<ChaveCriada?>("criação", async () =>
        {
            var lida = resposta.Deserialize<AuthenticatorAttestationRawResponse>();
            if (lida is null) return null;
            var credencial = await _fido2.MakeNewCredentialAsync(new MakeNewCredentialParams
            {
                AttestationResponse = lida,
                OriginalOptions = CredentialCreateOptions.FromJson(pedido),
                // A repetição é conferida no serviço, com o banco
                IsCredentialIdUniqueToUserCallback = (_, _) => Task.FromResult(true),
            }, ct);
            return new ChaveCriada(ParaBase64Url(credencial.Id), credencial.PublicKey, credencial.SignCount);
        });

    public string? LerCredencial(JsonElement resposta) =>
        LerEntrada(resposta)?.RawId is { Length: > 0 } id ? ParaBase64Url(id) : null;

    public Task<uint?> ConferirEntradaAsync(string pedido, JsonElement resposta, ChaveDeAcesso chave, CancellationToken ct) =>
        ConferirAsync<uint?>("entrada", async () =>
        {
            var lida = LerEntrada(resposta);
            // Sem e-mail digitado, é o aparelho quem diz de quem é a chave: sem isso não dá para conferir o dono
            if (lida?.Response?.UserHandle is not { Length: > 0 }) return null;
            var conferida = await _fido2.MakeAssertionAsync(new MakeAssertionParams
            {
                AssertionResponse = lida,
                OriginalOptions = AssertionOptions.FromJson(pedido),
                StoredPublicKey = chave.ChavePublica,
                StoredSignatureCounter = (uint)chave.Contador,
                IsUserHandleOwnerOfCredentialIdCallback = (dono, _) => Task.FromResult(
                    ParaBase64Url(dono.CredentialId) == chave.Credencial && dono.UserHandle.AsSpan().SequenceEqual(chave.UsuarioId.ToByteArray())),
            }, ct);
            return conferida.SignCount;
        });

    private AuthenticatorAssertionRawResponse? LerEntrada(JsonElement resposta)
    {
        try
        {
            return resposta.Deserialize(FidoModelSerializerContext.Default.AuthenticatorAssertionRawResponse);
        }
        catch (Exception erro) when (erro is JsonException or FormatException or InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>A resposta vem de fora e pode ter qualquer coisa: o que não der para conferir é recusado, nunca erro 500.</summary>
    private async Task<T?> ConferirAsync<T>(string etapa, Func<Task<T?>> conferir)
    {
        try
        {
            return await conferir();
        }
        catch (Exception erro) when (erro is not OperationCanceledException)
        {
            // Só o motivo: nada da resposta do aparelho vai para o log
            logger.LogWarning("Chave de acesso recusada na {Etapa}: {Motivo}", etapa, erro is Fido2VerificationException f ? f.Code : erro.GetType().Name);
            return default;
        }
    }

    private static string ParaBase64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] DeBase64Url(string texto)
    {
        var base64 = texto.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(base64.PadRight(base64.Length + (4 - base64.Length % 4) % 4, '='));
    }
}
