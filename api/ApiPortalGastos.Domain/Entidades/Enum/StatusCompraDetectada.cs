namespace ApiPortalGastos.Domain.Entidades.Enum;

/// <summary>Situação de uma compra avisada pelo atalho do iPhone.</summary>
public enum StatusCompraDetectada
{
    /// <summary>Ainda não revisada: não conta em nenhum total.</summary>
    Pendente = 0,
    /// <summary>O usuário lançou a compra no mês.</summary>
    Incluida = 1,
    /// <summary>O usuário decidiu não lançar.</summary>
    Descartada = 2,
}
