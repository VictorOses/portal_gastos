using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

public class Lancamento : EntityBase
{
    public const int DescricaoTamanhoMaximo = 120;
    public const int ItensMaximo = 200;

    private readonly List<ItemLancamento> _itens = [];

    // EF Core
    private Lancamento() { }

    internal Lancamento(Guid? id, Guid mesId, string competencia, CategoriaLancamento categoria, DadosLancamento dados)
        : base(id)
    {
        MesId = mesId;
        Atualizar(competencia, categoria, dados);
    }

    public Guid MesId { get; private set; }
    public CategoriaLancamento Categoria { get; private set; }
    public string Descricao { get; private set; } = null!;
    /// <summary>Em lançamentos agrupados, é sempre a soma dos itens.</summary>
    public decimal Valor { get; private set; }
    public DateOnly Data { get; private set; }
    /// <summary>Num agrupado, vale para os itens que não têm cartão próprio.</summary>
    public Guid? CartaoId { get; private set; }
    public int? ParcelaAtual { get; private set; }
    public int? TotalParcelas { get; private set; }
    /// <summary>Gasto fixo ou compartilhado marcado para se repetir: é copiado para o mês seguinte.
    /// Só repete o que for marcado — nenhuma categoria copia automaticamente sem essa marcação.</summary>
    public bool Recorrente { get; private set; }
    /// <summary>Tag que classifica a compra (opcional; no máximo uma).</summary>
    public Guid? TagId { get; private set; }
    /// <summary>Onde a compra foi feita (ver LocalDaCompra). Só na compra em si: não vai para as parcelas e cópias dos meses seguintes.</summary>
    public string? Local { get; private set; }

    /// <summary>Itens de um lançamento agrupado (vazio = lançamento simples).</summary>
    public IReadOnlyCollection<ItemLancamento> Itens => _itens;

    public bool EhGasto => Categoria != CategoriaLancamento.Receita;

    /// <summary>Categorias que podem ter parcelas (cartão de crédito ou compartilhado comprado parcelado).</summary>
    private static bool PodeSerParcelado(CategoriaLancamento categoria) =>
        categoria is CategoriaLancamento.CartaoCredito or CategoriaLancamento.Compartilhado;

    /// <summary>Parcela que ainda continua no mês seguinte.</summary>
    public bool TemParcelaSeguinte =>
        PodeSerParcelado(Categoria) && ParcelaAtual.HasValue && TotalParcelas.HasValue && ParcelaAtual < TotalParcelas;

    /// <param name="categoria">Pode ser outra: valem as regras da nova categoria.</param>
    internal void Atualizar(string competencia, CategoriaLancamento categoria, DadosLancamento dados)
    {
        if (!System.Enum.IsDefined(categoria)) throw new RegraDeNegocioException("Categoria inválida.");
        var descricao = (dados.Descricao ?? string.Empty).Trim();
        if (descricao.Length == 0) throw new RegraDeNegocioException("Informe uma descrição.");
        if (descricao.Length > DescricaoTamanhoMaximo) throw new RegraDeNegocioException($"A descrição deve ter até {DescricaoTamanhoMaximo} caracteres.");
        if (!Competencia.Contem(competencia, dados.Data)) throw new RegraDeNegocioException("A data precisa estar dentro do mês selecionado.");

        if (categoria == CategoriaLancamento.CartaoCredito && dados.CartaoId is null)
        {
            throw new RegraDeNegocioException("Escolha um cartão para lançar gastos no crédito.");
        }
        if (categoria == CategoriaLancamento.Receita && (dados.CartaoId is not null || dados.Itens?.Any(i => i.CartaoId is not null) == true))
        {
            throw new RegraDeNegocioException("Entradas não podem ser vinculadas a um cartão.");
        }

        if (dados.ParcelaAtual.HasValue != dados.TotalParcelas.HasValue)
        {
            throw new RegraDeNegocioException("Preencha a parcela atual e o total de parcelas.");
        }
        if (dados.ParcelaAtual.HasValue)
        {
            if (!PodeSerParcelado(categoria)) throw new RegraDeNegocioException("Só compras no cartão de crédito ou gastos compartilhados podem ser parcelados.");
            if (dados.CartaoId is null) throw new RegraDeNegocioException("Escolha um cartão para parcelar esse gasto.");
            if (dados.ParcelaAtual < 1 || dados.ParcelaAtual > dados.TotalParcelas) throw new RegraDeNegocioException("A parcela atual deve estar entre 1 e o total.");
        }
        if (dados.Recorrente && categoria is not (CategoriaLancamento.GastoFixo or CategoriaLancamento.Compartilhado))
        {
            throw new RegraDeNegocioException("Só gastos fixos ou compartilhados podem ser marcados para repetir nos próximos meses.");
        }

        // Agrupado: o valor é a soma dos itens (validados antes de alterar qualquer coisa)
        var dadosItens = dados.Itens ?? [];
        if (dadosItens.Count > ItensMaximo) throw new RegraDeNegocioException($"Um grupo pode ter até {ItensMaximo} itens.");
        if (dadosItens.Count > 0 && dados.ParcelaAtual.HasValue)
        {
            throw new RegraDeNegocioException("Lançamentos agrupados não podem ser parcelados.");
        }
        var itens = dadosItens.Select(i => new ItemLancamento(Id, competencia, i)).ToList();
        var valor = itens.Count > 0 ? itens.Sum(i => i.Valor) : dados.Valor;
        if (valor <= 0) throw new RegraDeNegocioException("Informe um valor maior que zero.");

        Categoria = categoria;
        Descricao = descricao;
        Valor = valor;
        Data = dados.Data;
        CartaoId = dados.CartaoId;
        ParcelaAtual = dados.ParcelaAtual;
        TotalParcelas = dados.TotalParcelas;
        Recorrente = dados.Recorrente;
        TagId = dados.TagId;
        Local = LocalDaCompra.Limpar(dados.Local);
        _itens.Clear();
        _itens.AddRange(itens);
    }
}

/// <summary>Campos editáveis de um lançamento.</summary>
/// <param name="Itens">Preenchido = lançamento agrupado; o Valor informado é ignorado (vira a soma dos itens).</param>
/// <param name="Recorrente">Só para gastos fixos ou compartilhados: copiar para os próximos meses.</param>
/// <param name="TagId">Tag da compra (a validação de que é do usuário fica no serviço).</param>
/// <param name="Local">Onde a compra foi feita (vazio = sem local).</param>
public sealed record DadosLancamento(
    string Descricao,
    decimal Valor,
    DateOnly Data,
    Guid? CartaoId = null,
    int? ParcelaAtual = null,
    int? TotalParcelas = null,
    IReadOnlyList<DadosItem>? Itens = null,
    bool Recorrente = false,
    Guid? TagId = null,
    string? Local = null);
