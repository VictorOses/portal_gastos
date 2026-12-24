using System.Globalization;
using System.Text.RegularExpressions;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Aviso de compra recebido do atalho do iPhone (notificação do banco). É só um aviso: nunca vira lançamento
/// sozinho, e não entra em nenhum total até o usuário incluir.
/// </summary>
public partial class CompraDetectada : EntityBase
{
    public const int LojaTamanhoMaximo = 120;
    public const int ChaveDeDuplicidadeTamanhoMaximo = 200;

    [GeneratedRegex(@"^(\d{4})?$")]
    private static partial Regex QuatroDigitos();

    // EF Core
    private CompraDetectada() { }

    public CompraDetectada(Guid usuarioId, string loja, decimal valor, DateOnly data, TimeOnly hora, string finalDoCartao, string? local = null, string? nomeDoCartao = null)
    {
        var lojaLimpa = (loja ?? string.Empty).Trim();
        if (lojaLimpa.Length == 0) throw new RegraDeNegocioException("Informe a loja da compra.");
        if (lojaLimpa.Length > LojaTamanhoMaximo) lojaLimpa = lojaLimpa[..LojaTamanhoMaximo].TrimEnd();
        if (valor <= 0) throw new RegraDeNegocioException("O valor da compra deve ser maior que zero.");
        if (!QuatroDigitos().IsMatch(finalDoCartao ?? string.Empty)) throw new RegraDeNegocioException("O final do cartão deve ter 4 dígitos ou ficar vazio.");

        UsuarioId = usuarioId;
        Loja = lojaLimpa;
        Valor = decimal.Round(valor, 2, MidpointRounding.AwayFromZero);
        Data = data;
        Hora = hora;
        FinalDoCartao = finalDoCartao ?? string.Empty;
        NomeDoCartao = FinalDoCartao.Length == 0 ? LimparNomeDoCartao(nomeDoCartao) : null;
        Local = LocalDaCompra.Limpar(local);
        ChaveDeDuplicidade = GerarChaveDeDuplicidade(Loja, Valor, data, hora, FinalDoCartao);
    }

    public Guid UsuarioId { get; private set; }
    public string Loja { get; private set; } = null!;
    public decimal Valor { get; private set; }
    /// <summary>Data e hora da compra, no horário de Brasília, como o banco informa.</summary>
    public DateOnly Data { get; private set; }
    public TimeOnly Hora { get; private set; }
    /// <summary>Só os 4 últimos dígitos, para o usuário reconhecer o cartão. Vazio se o banco não informar.</summary>
    public string FinalDoCartao { get; private set; } = null!;
    /// <summary>Nome do cartão no aviso, para os bancos que não informam o final.</summary>
    public string? NomeDoCartao { get; private set; }
    /// <summary>Onde o iPhone estava (ver LocalDaCompra). Só existe enquanto o aviso está pendente: ao incluir, passa para o lançamento.</summary>
    public string? Local { get; private set; }
    public StatusCompraDetectada Status { get; private set; } = StatusCompraDetectada.Pendente;
    /// <summary>O iOS pode avisar duas vezes a mesma compra; a mesma chave não é gravada de novo.</summary>
    public string ChaveDeDuplicidade { get; private set; } = null!;

    public void Incluir() => Encerrar(StatusCompraDetectada.Incluida);
    public void Descartar() => Encerrar(StatusCompraDetectada.Descartada);
    public void VoltarParaPendente() => Status = StatusCompraDetectada.Pendente;

    /// <summary>Define, corrige ou apaga (vazio) o local. Aviso já tratado não guarda local.</summary>
    public void DefinirLocal(string? local) => Local = Status == StatusCompraDetectada.Pendente ? LocalDaCompra.Limpar(local) : null;

    private void Encerrar(StatusCompraDetectada status)
    {
        Status = status;
        Local = null;
    }

    /// <summary>Nome estranho não pode custar o aviso: fica sem nome e o usuário escolhe o cartão.</summary>
    private static string? LimparNomeDoCartao(string? nome)
    {
        var limpo = (nome ?? string.Empty).Trim();
        return limpo.Length is 0 or > IdentificacaoDeCartao.TextoTamanhoMaximo || IdentificacaoDeCartao.PareceNumeroCompleto(limpo) ? null : limpo;
    }

    public static string GerarChaveDeDuplicidade(string loja, decimal valor, DateOnly data, TimeOnly hora, string finalDoCartao)
    {
        var inv = CultureInfo.InvariantCulture;
        var chave = string.Create(inv, $"{finalDoCartao}|{valor:0.00}|{data:yyyyMMdd}|{hora:HHmm}|{ApelidoDeLoja.GerarChave(loja)}");
        return chave.Length > ChaveDeDuplicidadeTamanhoMaximo ? chave[..ChaveDeDuplicidadeTamanhoMaximo] : chave;
    }
}
