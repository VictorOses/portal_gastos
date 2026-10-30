namespace ApiPortalGastos.Domain.Entidades.Enum;

public enum CategoriaLancamento
{
    /// <summary>Gasto fixo mensal (copiado para os meses seguintes)</summary>
    GastoFixo = 1,

    /// <summary>Compra no cartão de crédito (pode ser parcelada)</summary>
    CartaoCredito = 2,

    /// <summary>Pagamento via PIX</summary>
    Pix = 3,

    /// <summary>Gasto extra do dia a dia</summary>
    GastoExtra = 4,

    /// <summary>Entrada de dinheiro além do salário (renda extra, freelance, etc.)</summary>
    Receita = 5,

    /// <summary>Gasto dividido com outra pessoa: no saldo entra só a parte do usuário (PercentualCompartilhado do mês)</summary>
    Compartilhado = 6
}
