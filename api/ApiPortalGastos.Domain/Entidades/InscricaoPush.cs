using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Inscrição de um navegador/PWA para receber notificações Web Push (ex.: aviso de compra detectada).
/// O endpoint identifica o navegador/dispositivo; é único mesmo entre contas diferentes.
/// </summary>
public class InscricaoPush : EntityBase
{
    public const int EndpointTamanhoMaximo = 500;
    public const int ChaveTamanhoMaximo = 255;

    // EF Core
    private InscricaoPush() { }

    public InscricaoPush(Guid usuarioId, string endpoint, string chaveP256dh, string chaveAuth)
    {
        if (string.IsNullOrWhiteSpace(endpoint)) throw new RegraDeNegocioException("Informe o endpoint da inscrição.");
        if (string.IsNullOrWhiteSpace(chaveP256dh)) throw new RegraDeNegocioException("Informe a chave p256dh da inscrição.");
        if (string.IsNullOrWhiteSpace(chaveAuth)) throw new RegraDeNegocioException("Informe a chave auth da inscrição.");

        UsuarioId = usuarioId;
        Endpoint = endpoint.Trim();
        ChaveP256dh = chaveP256dh.Trim();
        ChaveAuth = chaveAuth.Trim();
    }

    public Guid UsuarioId { get; private set; }
    public string Endpoint { get; private set; } = null!;
    public string ChaveP256dh { get; private set; } = null!;
    public string ChaveAuth { get; private set; } = null!;

    /// <summary>O mesmo endpoint pode ser reinscrito (ex.: outra conta no mesmo navegador): atualiza o dono e as chaves.</summary>
    public void Atualizar(Guid usuarioId, string chaveP256dh, string chaveAuth)
    {
        if (string.IsNullOrWhiteSpace(chaveP256dh)) throw new RegraDeNegocioException("Informe a chave p256dh da inscrição.");
        if (string.IsNullOrWhiteSpace(chaveAuth)) throw new RegraDeNegocioException("Informe a chave auth da inscrição.");

        UsuarioId = usuarioId;
        ChaveP256dh = chaveP256dh.Trim();
        ChaveAuth = chaveAuth.Trim();
    }
}
