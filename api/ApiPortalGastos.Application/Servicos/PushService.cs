using System.Net;
using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Entidades;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using WebPush;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Notificações Web Push (ex.: aviso de compra detectada) para os navegadores/PWA inscritos do usuário.
/// Recurso best-effort: nunca lança exceção que quebre quem chama. Sem as chaves VAPID configuradas
/// (<see cref="PushConfig"/>), simplesmente não envia nada.
/// </summary>
public class PushService(IAppDbContext db, PushConfig config, ILogger<PushService> logger)
{
    /// <summary>Cria ou atualiza a inscrição (idempotente: o mesmo endpoint não duplica).</summary>
    public async Task InscreverAsync(Guid usuarioId, string endpoint, string chaveP256dh, string chaveAuth, CancellationToken ct)
    {
        var existente = await db.InscricoesPush.FirstOrDefaultAsync(i => i.Endpoint == endpoint, ct);
        if (existente is null)
        {
            db.InscricoesPush.Add(new InscricaoPush(usuarioId, endpoint, chaveP256dh, chaveAuth));
        }
        else
        {
            existente.Atualizar(usuarioId, chaveP256dh, chaveAuth);
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>Remove a inscrição daquele usuário com aquele endpoint; não erra se não existir.</summary>
    public async Task RemoverAsync(Guid usuarioId, string endpoint, CancellationToken ct)
    {
        var existente = await db.InscricoesPush.FirstOrDefaultAsync(i => i.UsuarioId == usuarioId && i.Endpoint == endpoint, ct);
        if (existente is null) return;

        db.InscricoesPush.Remove(existente);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Chave pública VAPID para o front assinar a inscrição; null quando o recurso não está configurado.</summary>
    public string? ObterChavePublica() => config.ChavePublica;

    /// <summary>Envia para todas as inscrições do usuário. Nunca lança: configuração ausente, inscrição expirada
    /// (404/410, removida) e qualquer outro erro de envio são apenas registrados em log.</summary>
    public async Task EnviarAsync(Guid usuarioId, string titulo, string corpo, CancellationToken ct)
    {
        if (!config.Configurado)
        {
            logger.LogInformation("Push desligado: configure Push:ChavePublica e Push:ChavePrivada para habilitar.");
            return;
        }

        var inscricoes = await db.InscricoesPush.Where(i => i.UsuarioId == usuarioId).ToListAsync(ct);
        if (inscricoes.Count == 0) return;

        var vapid = new VapidDetails(config.Assunto, config.ChavePublica, config.ChavePrivada);
        var payload = JsonSerializer.Serialize(new { title = titulo, body = corpo });
        using var cliente = new WebPushClient();

        var removidas = false;
        foreach (var inscricao in inscricoes)
        {
            try
            {
                var subscription = new PushSubscription(inscricao.Endpoint, inscricao.ChaveP256dh, inscricao.ChaveAuth);
                await cliente.SendNotificationAsync(subscription, payload, vapid, ct);
            }
            catch (WebPushException ex) when (ex.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
            {
                // Inscrição expirada/inválida no navegador: não adianta tentar de novo
                db.InscricoesPush.Remove(inscricao);
                removidas = true;
            }
            catch (Exception ex)
            {
                // Best-effort: nunca derruba o fluxo que chamou (ex.: captura de compra)
                logger.LogWarning(ex, "Falha ao enviar notificação push para a inscrição {InscricaoId}.", inscricao.Id);
            }
        }

        if (removidas) await db.SaveChangesAsync(ct);
    }
}
