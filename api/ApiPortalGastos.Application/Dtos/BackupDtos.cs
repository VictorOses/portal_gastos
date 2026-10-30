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

    public EstadoBackup? Estado => Data ?? (Cards is not null && MonthlyData is not null
        ? new EstadoBackup { Cards = Cards, MonthlyData = MonthlyData, Tags = Tags }
        : null);
}

public sealed class EstadoBackup
{
    public List<CartaoBackup> Cards { get; set; } = [];
    public Dictionary<string, MesBackup> MonthlyData { get; set; } = [];
    /// <summary>Ausente em backups antigos (a conta mantém as tags que já tem).</summary>
    public List<TagBackup>? Tags { get; set; }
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
}

public sealed class MesBackup
{
    public string Month { get; set; } = "";
    public decimal Salary { get; set; }
    public decimal CarryOverBalance { get; set; }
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
}

public sealed record ImportacaoResultadoDto(int Meses, int Lancamentos, int Cartoes, IReadOnlyList<string> Ignorados);
