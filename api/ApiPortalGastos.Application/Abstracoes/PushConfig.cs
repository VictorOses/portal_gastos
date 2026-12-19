namespace ApiPortalGastos.Application.Abstracoes;

/// <summary>
/// Chaves VAPID (<c>Push:ChavePublica</c>/<c>Push:ChavePrivada</c>) usadas para enviar notificações Web Push.
/// Gere um par com <c>WebPush.VapidHelper.GenerateVapidKeys()</c>; nunca reaproveite a chave de desenvolvimento
/// em produção. Sem configuração, <see cref="Configurado"/> é false e o envio vira no-op (recurso best-effort).
/// </summary>
public sealed class PushConfig(string? chavePublica, string? chavePrivada, string? assunto = null)
{
    /// <summary>Identifica o remetente perante o serviço de push do navegador (exigido pelo protocolo VAPID);
    /// não envia e-mail nenhum. Opcional: <c>Push:Assunto</c>, com um valor padrão quando não configurado.</summary>
    private const string AssuntoPadrao = "mailto:contato@portalgastos.app";

    public string? ChavePublica { get; } = string.IsNullOrWhiteSpace(chavePublica) ? null : chavePublica;
    public string? ChavePrivada { get; } = string.IsNullOrWhiteSpace(chavePrivada) ? null : chavePrivada;
    public string Assunto { get; } = string.IsNullOrWhiteSpace(assunto) ? AssuntoPadrao : assunto;

    public bool Configurado => ChavePublica is not null && ChavePrivada is not null;
}
