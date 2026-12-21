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

    public CompraDetectada(Guid usuarioId, string loja, decimal valor, DateOnly data, TimeOnly hora, string finalDoCartao)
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
    public StatusCompraDetectada Status { get; private set; } = StatusCompraDetectada.Pendente;
    /// <summary>O iOS pode avisar duas vezes a mesma compra; a mesma chave não é gravada de novo.</summary>
    public string ChaveDeDuplicidade { get; private set; } = null!;

    public void Incluir() => Status = StatusCompraDetectada.Incluida;
    public void Descartar() => Status = StatusCompraDetectada.Descartada;
    public void VoltarParaPendente() => Status = StatusCompraDetectada.Pendente;

    public static string GerarChaveDeDuplicidade(string loja, decimal valor, DateOnly data, TimeOnly hora, string finalDoCartao)
    {
        var inv = CultureInfo.InvariantCulture;
        var chave = string.Create(inv, $"{finalDoCartao}|{valor:0.00}|{data:yyyyMMdd}|{hora:HHmm}|{ApelidoDeLoja.GerarChave(loja)}");
        return chave.Length > ChaveDeDuplicidadeTamanhoMaximo ? chave[..ChaveDeDuplicidadeTamanhoMaximo] : chave;
    }
}
