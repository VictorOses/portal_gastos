using System.Security.Cryptography;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Pedidos de chave de acesso à espera da resposta do aparelho. Cada um vale uma vez só e por poucos minutos, para uma resposta
/// antiga não servir de novo. Fica na memória: se a API reiniciar no meio, basta tocar no botão outra vez.
/// </summary>
public sealed class PedidosDeChaveDeAcesso(TimeProvider relogio)
{
    public static readonly TimeSpan Validade = TimeSpan.FromMinutes(5);
    /// <summary>Pedir para entrar não exige login: o teto impede que alguém encha a memória.</summary>
    public const int Maximo = 1000;

    private readonly Dictionary<string, Pendente> _pendentes = [];

    private sealed record Pendente(string Pedido, Guid? UsuarioId, DateTimeOffset VenceEm);

    /// <param name="usuarioId">Quem está ativando; null = pedido para entrar.</param>
    public string Guardar(string pedido, Guid? usuarioId)
    {
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var agora = relogio.GetUtcNow();
        lock (_pendentes)
        {
            foreach (var vencido in _pendentes.Where(p => p.Value.VenceEm <= agora).Select(p => p.Key).ToList()) _pendentes.Remove(vencido);
            if (_pendentes.Count >= Maximo) _pendentes.Remove(_pendentes.MinBy(p => p.Value.VenceEm).Key);
            _pendentes[id] = new Pendente(pedido, usuarioId, agora + Validade);
        }
        return id;
    }

    /// <summary>Devolve o pedido e o descarta. null = não existe, venceu ou é de outra pessoa.</summary>
    public string? Retirar(string? id, Guid? usuarioId)
    {
        if (string.IsNullOrEmpty(id)) return null;
        lock (_pendentes)
        {
            if (!_pendentes.Remove(id, out var pendente)) return null;
            return pendente.UsuarioId == usuarioId && pendente.VenceEm > relogio.GetUtcNow() ? pendente.Pedido : null;
        }
    }
}
