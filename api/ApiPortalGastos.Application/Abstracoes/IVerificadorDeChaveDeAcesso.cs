using System.Text.Json;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Abstracoes;

/// <summary>
/// Endereço em que as chaves de acesso valem (<c>ChaveDeAcesso:Dominio</c> e <c>ChaveDeAcesso:Origens</c>). O aparelho amarra a
/// chave ao domínio: se ele mudar, as chaves já criadas param de funcionar e cada pessoa precisa ativar de novo.
/// </summary>
public sealed class ChaveDeAcessoConfig(string? dominio, IEnumerable<string?> origens)
{
    public string Dominio { get; } = string.IsNullOrWhiteSpace(dominio) ? "localhost" : dominio.Trim();
    public IReadOnlySet<string> Origens { get; } =
        origens.Where(o => !string.IsNullOrWhiteSpace(o)).Select(o => o!.Trim()).ToHashSet();
}

/// <param name="Credencial">Identificador da chave, em base64url.</param>
public sealed record ChaveCriada(string Credencial, byte[] ChavePublica, uint Contador);

/// <summary>
/// Protocolo WebAuthn: monta o pedido que o navegador repassa ao aparelho e confere a resposta assinada. Pedido e resposta seguem
/// o JSON do padrão, por isso trafegam como estão. As conferências devolvem null quando a resposta não é válida.
/// </summary>
public interface IVerificadorDeChaveDeAcesso
{
    /// <param name="existentes">Chaves que a conta já tem: o aparelho recusa criar uma segunda.</param>
    string PedirCriacao(Usuario usuario, IEnumerable<string> existentes);

    /// <summary>Pedido para entrar. Não diz de quem é a chave: quem escolhe é o aparelho, e ninguém descobre quais contas existem.</summary>
    string PedirEntrada();

    Task<ChaveCriada?> ConferirCriacaoAsync(string pedido, JsonElement resposta, CancellationToken ct);

    string? LerCredencial(JsonElement resposta);

    /// <returns>O novo contador da chave.</returns>
    Task<uint?> ConferirEntradaAsync(string pedido, JsonElement resposta, ChaveDeAcesso chave, CancellationToken ct);
}
