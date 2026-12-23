using System.Security.Cryptography;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Quem mostra os próprios gastos compartilhados (dono) e quem os vê no app dela (convidado). Nenhum gasto é copiado: aqui fica só a ligação.
/// Nasce como convite, com um código de uso único, e vira ligação quando a outra pessoa aceita.
/// </summary>
public class Compartilhamento : EntityBase
{
    public const int CodigoTamanho = 8;
    public static readonly TimeSpan ValidadeDoCodigo = TimeSpan.FromHours(24);
    // Sem 0/O e 1/I/L: o código é copiado de um celular para outro
    private const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    // EF Core
    private Compartilhamento() { }

    public Compartilhamento(Guid donoId, DateTime agora)
    {
        DonoId = donoId;
        GerarCodigo(agora);
    }

    public Guid DonoId { get; private set; }
    /// <summary>Vazio enquanto ninguém aceitou.</summary>
    public Guid? ConvidadoId { get; private set; }
    /// <summary>Apagado ao ser usado. Fica legível porque o dono pode reabrir a tela para enviar de novo.</summary>
    public string? Codigo { get; private set; }
    public DateTime? CodigoExpiraEm { get; private set; }
    /// <summary>Primeira competência em que os gastos aparecem para o convidado.</summary>
    public string? Inicio { get; private set; }
    /// <summary>Primeira competência em que deixam de aparecer; vazio = continua valendo.</summary>
    public string? Fim { get; private set; }

    public bool CodigoValido(DateTime agora) => ConvidadoId is null && Codigo is not null && CodigoExpiraEm > agora;

    public bool ValeEm(string competencia) => ConvidadoId is not null
        && string.CompareOrdinal(competencia, Inicio) >= 0
        && (Fim is null || string.CompareOrdinal(competencia, Fim) < 0);

    /// <summary>Um código novo no lugar do anterior, que deixa de valer.</summary>
    public void GerarCodigo(DateTime agora)
    {
        if (ConvidadoId is not null) throw new RegraDeNegocioException("Pare de mostrar para a pessoa atual antes de gerar outro código.");
        Codigo = RandomNumberGenerator.GetString(Alfabeto, CodigoTamanho);
        CodigoExpiraEm = agora + ValidadeDoCodigo;
    }

    public void Aceitar(Guid convidadoId, string competencia)
    {
        if (convidadoId == DonoId) throw new RegraDeNegocioException("Este código é seu. Quem digita é a outra pessoa.");
        ConvidadoId = convidadoId;
        Inicio = Competencia.Validar(competencia);
        Codigo = null;
        CodigoExpiraEm = null;
    }

    /// <summary>Os meses anteriores a esta competência continuam aparecendo para o convidado.</summary>
    public void Encerrar(string competencia) => Fim ??= Competencia.Validar(competencia);

    /// <summary>Aceita com ou sem o hífen e em minúsculas.</summary>
    public static string NormalizarCodigo(string? codigo) =>
        new((codigo ?? string.Empty).ToUpperInvariant().Where(char.IsAsciiLetterOrDigit).ToArray());
}
