namespace ApiPortalGastos.Application.Financas.Faturas;

public enum TipoLinhaFatura
{
    Compra = 1,
    Estorno = 2,
    /// <summary>Pagamento da fatura anterior: nunca vira despesa.</summary>
    Pagamento = 3,
}

/// <summary>Linha de uma fatura, no formato comum a todos os bancos.</summary>
/// <param name="Numero">Linha no arquivo (o cabeçalho é a 1).</param>
/// <param name="Descricao">Sem o sufixo de parcela.</param>
/// <param name="Valor">Sempre positivo; o sentido é dado pelo <paramref name="Tipo"/>.</param>
public sealed record LinhaFatura(
    int Numero,
    DateOnly Data,
    string Descricao,
    decimal Valor,
    TipoLinhaFatura Tipo,
    int? ParcelaAtual = null,
    int? TotalParcelas = null);
