namespace ApiPortalGastos.Application.Dtos;

// Mesmo formato do arquivo de backup gerado pelo front (nomes em inglês de propósito)

public sealed class BackupArquivo
{
    public string? App { get; set; }
    public int? Version { get; set; }
    public DateTime? ExportedAt { get; set; }
    public EstadoBackup? Data { get; set; }

    // Também aceita o conteúdo bruto do localStorage (sem o envelope)
    public List<CartaoBackup>? Cards { get; set; }
    public Dictionary<string, MesBackup>? MonthlyData { get; set; }
    public List<TagBackup>? Tags { get; set; }
    public Dictionary<string, string>? HiddenCategories { get; set; }
    public List<ApelidoBackup>? StoreAliases { get; set; }

    public EstadoBackup? Estado => Data ?? (Cards is not null && MonthlyData is not null
        ? new EstadoBackup {
            Cards = Cards, MonthlyData = MonthlyData, Tags = Tags, HiddenCategories = HiddenCategories, StoreAliases = StoreAliases,
        }
        : null);
}

public sealed class EstadoBackup
{
    public List<CartaoBackup> Cards { get; set; } = [];
    public Dictionary<string, MesBackup> MonthlyData { get; set; } = [];
    /// <summary>Ausente em backups antigos (a conta mantém as tags que já tem).</summary>
    public List<TagBackup>? Tags { get; set; }
    /// <summary>Categoria escondida → primeiro mês (yyyy-MM) em que deixa de contar. Ausente em backups antigos (a conta mantém as dela).</summary>
    public Dictionary<string, string>? HiddenCategories { get; set; }
    /// <summary>Nomes aprendidos na conciliação. Ausente em backups antigos (a conta mantém os dela).</summary>
    public List<ApelidoBackup>? StoreAliases { get; set; }
}

public sealed class ApelidoBackup
{
    /// <summary>Descrição como vem na fatura.</summary>
    public string Description { get; set; } = "";
    public string? NameInApp { get; set; }
    public string? Category { get; set; }
    public string? TagId { get; set; }
    /// <summary>true = a descrição é sempre ignorada na conciliação.</summary>
    public bool? Ignore { get; set; }
}

public sealed class TagBackup
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>false = tag excluída (mantida por causa dos lançamentos antigos).</summary>
    public bool? Active { get; set; }
}

public sealed class CartaoBackup
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public decimal Limit { get; set; }
    public int ClosingDay { get; set; }
    /// <summary>false = cartão removido (mantido por causa dos lançamentos antigos).</summary>
    public bool? Active { get; set; }
    /// <summary>Finais ou nomes que o banco usa nos avisos. Ausente em backups antigos.</summary>
    public List<string>? Identifiers { get; set; }
}

public sealed class MesBackup
{
    public string Month { get; set; } = "";
    public decimal Salary { get; set; }
    /// <summary>Só informativo: ao importar, é recalculado (ou vale o PreviousBalance).</summary>
    public decimal CarryOverBalance { get; set; }
    /// <summary>Quanto sobrou na conta no mês anterior, digitado pelo usuário (ausente = cálculo automático).</summary>
    public decimal? PreviousBalance { get; set; }
    /// <summary>Anotação livre do mês.</summary>
    public string? Note { get; set; }
    public decimal TargetReserve { get; set; }
    /// <summary>Sua parte nos gastos compartilhados (ausente em backups antigos = 60%).</summary>
    public decimal? SharedPercent { get; set; }
    public List<LancamentoBackup> Transactions { get; set; } = [];
}

public sealed class ItemBackup
{
    public string Description { get; set; } = "";
    public decimal Value { get; set; }
    public string Date { get; set; } = "";
    public string? TagId { get; set; }
    /// <summary>Cartão próprio do item (ausente = vale o do grupo).</summary>
    public string? CardId { get; set; }
}

public sealed class LancamentoBackup
{
    public string Id { get; set; } = "";
    public string Description { get; set; } = "";
    public decimal Value { get; set; }
    public string Date { get; set; } = "";
    public string Category { get; set; } = "";
    public string? CardId { get; set; }
    public int? TotalInstallments { get; set; }
    public int? CurrentInstallment { get; set; }
    /// <summary>Itens de um lançamento agrupado.</summary>
    public List<ItemBackup>? Items { get; set; }
    /// <summary>Compartilhado que se repete nos próximos meses.</summary>
    public bool? Recurring { get; set; }
    public string? TagId { get; set; }
    /// <summary>Onde a compra foi feita, uma informação por linha.</summary>
    public string? Place { get; set; }
}

public sealed record ImportacaoResultadoDto(int Meses, int Lancamentos, int Cartoes, IReadOnlyList<string> Ignorados);
