using System.Security.Cryptography;
using System.Text;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Financas;

public sealed record ItemResolvido(Guid Id, string Descricao, decimal Valor, DateOnly Data, Guid? TagId = null, Guid? CartaoId = null)
{
    public static ItemResolvido De(ItemLancamento i) => new(i.Id, i.Descricao, i.Valor, i.Data, i.TagId, i.CartaoId);
}

public sealed record LancamentoResolvido(
    Guid Id,
    CategoriaLancamento Categoria,
    string Descricao,
    decimal Valor,
    DateOnly Data,
    Guid? CartaoId,
    int? ParcelaAtual,
    int? TotalParcelas,
    IReadOnlyList<ItemResolvido> Itens,
    bool Recorrente = false,
    Guid? TagId = null,
    string? Local = null)
{
    public bool EhGasto => Categoria != CategoriaLancamento.Receita;

    public bool TemParcelaSeguinte =>
        Categoria is CategoriaLancamento.CartaoCredito or CategoriaLancamento.Compartilhado
        && ParcelaAtual.HasValue && TotalParcelas.HasValue && ParcelaAtual < TotalParcelas;

    /// <summary>
    /// O que deste lançamento está em um cartão: num agrupado, só os itens dele (item sem cartão próprio usa o do grupo).
    /// Nulo = nada deste lançamento está nesse cartão.
    /// </summary>
    public LancamentoResolvido? ParteNoCartao(Guid cartaoId)
    {
        if (Itens.Count == 0) return CartaoId == cartaoId ? this : null;
        var itens = Itens.Where(i => (i.CartaoId ?? CartaoId) == cartaoId).ToList();
        return itens.Count == 0 ? null : this with { CartaoId = cartaoId, Itens = itens, Valor = itens.Sum(i => i.Valor) };
    }

    public static LancamentoResolvido De(Lancamento l) =>
        new(l.Id, l.Categoria, l.Descricao, l.Valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas,
            l.Itens.OrderBy(i => i.Data).Select(ItemResolvido.De).ToList(), l.Recorrente, l.TagId, l.Local);
}

/// <param name="Compartilhados">Total dos gastos compartilhados (valor cheio).</param>
/// <param name="MinhaParteCompartilhados">Parte do usuário nos compartilhados — é o que entra em Gastos.</param>
public sealed record Totais(
    decimal Receita,
    decimal Fixos,
    decimal Cartao,
    decimal Pix,
    decimal Extras,
    decimal Compartilhados,
    decimal MinhaParteCompartilhados,
    decimal Gastos,
    decimal Saldo);

/// <param name="SaldoAnteriorInformadoPeloUsuario">true = o saldo anterior veio de um valor que o usuário digitou, não do cálculo automático.</param>
/// <param name="Nota">Anotação livre do mês; não é herdada por meses derivados (é específica de cada mês).</param>
public sealed record MesResolvido(
    string Competencia,
    bool Salvo,
    decimal Salario,
    decimal ReservaDesejada,
    decimal PercentualCompartilhado,
    decimal SaldoAnterior,
    IReadOnlyList<LancamentoResolvido> Lancamentos,
    bool SaldoAnteriorInformadoPeloUsuario = false,
    string? Nota = null)
{
    /// <summary>Categorias escondidas pelo usuário neste mês: os lançamentos continuam na lista, mas não contam.</summary>
    public IReadOnlySet<CategoriaLancamento> CategoriasOcultas { get; init; } = new HashSet<CategoriaLancamento>();

    /// <summary>Compartilhados de quem divide com o usuário (só leitura). Não estão em <see cref="Lancamentos"/>, mas a parte dele conta em <see cref="Gastos"/>.</summary>
    public RecebidoResolvido? Recebido { get; init; }

    /// <summary>Quem vê os compartilhados do usuário neste mês.</summary>
    public string? CompartilhadoCom { get; init; }

    public bool Contabiliza(CategoriaLancamento categoria) => !CategoriasOcultas.Contains(categoria);

    /// <summary>Total de uma categoria (zero se ela estiver escondida).</summary>
    public decimal TotalDe(CategoriaLancamento categoria) =>
        Contabiliza(categoria) ? Lancamentos.Where(l => l.Categoria == categoria).Sum(l => l.Valor) : 0m;

    public decimal Entradas => Salario + TotalDe(CategoriaLancamento.Receita);

    /// <summary>Parte do usuário nos gastos compartilhados, arredondada em centavos.</summary>
    public decimal MinhaParteCompartilhados =>
        Math.Round(TotalDe(CategoriaLancamento.Compartilhado) * PercentualCompartilhado / 100m, 2, MidpointRounding.AwayFromZero);

    /// <summary>Gastos do usuário: tudo o que não é entrada, mas dos compartilhados (os dele e os recebidos) só a parte dele.</summary>
    public decimal Gastos =>
        Lancamentos.Where(l => l.EhGasto && l.Categoria != CategoriaLancamento.Compartilhado && Contabiliza(l.Categoria)).Sum(l => l.Valor)
        + MinhaParteCompartilhados
        + (Recebido?.MinhaParte ?? 0m);

    public Totais Totais
    {
        get
        {
            var receita = Entradas + SaldoAnterior;
            return new Totais(
                Receita: receita,
                Fixos: TotalDe(CategoriaLancamento.GastoFixo),
                Cartao: TotalDe(CategoriaLancamento.CartaoCredito),
                Pix: TotalDe(CategoriaLancamento.Pix),
                Extras: TotalDe(CategoriaLancamento.GastoExtra),
                Compartilhados: TotalDe(CategoriaLancamento.Compartilhado),
                MinhaParteCompartilhados: MinhaParteCompartilhados,
                Gastos: Gastos,
                Saldo: receita - Gastos);
        }
    }

    /// <summary>
    /// Somente a reserva (ou o saldo do mês, se for menor) fica na conta para o mês seguinte.
    /// O saldo considerado é o do próprio mês, sem o saldo herdado (regra original do app).
    /// </summary>
    public decimal SaldoParaProximoMes => Math.Min(Entradas - Gastos, ReservaDesejada);
}

/// <summary>
/// Resolve qualquer mês de um usuário:
/// - meses salvos mantêm os próprios lançamentos;
/// - meses não salvos são derivados do anterior, em cadeia até o primeiro mês salvo
///   (gastos fixos, parcelas em aberto e compartilhados recorrentes são copiados; reserva e % compartilhado são herdados);
/// - o saldo anterior é sempre recalculado, então editar um mês passado atualiza os seguintes;
/// - categorias escondidas não contam a partir do mês em que foram escondidas (mas continuam sendo copiadas).
/// </summary>
public sealed class ResolvedorDeMeses
{
    private readonly IReadOnlyDictionary<string, MesFinanceiro> _salvos;
    private readonly string? _primeiraCompetencia;
    private readonly IReadOnlyList<CategoriaOculta> _ocultas;
    private readonly Compartilhamentos? _compartilhamentos;
    private readonly Dictionary<string, MesResolvido> _cache = new(StringComparer.Ordinal);

    /// <param name="compartilhamentos">Só quando o resultado inclui o que o usuário recebe de quem divide gastos com ele.</param>
    public ResolvedorDeMeses(IEnumerable<MesFinanceiro> mesesSalvos, IEnumerable<CategoriaOculta>? categoriasOcultas = null, Compartilhamentos? compartilhamentos = null)
    {
        _compartilhamentos = compartilhamentos;
        _salvos = mesesSalvos.ToDictionary(m => m.Competencia, StringComparer.Ordinal);
        _ocultas = categoriasOcultas?.ToList() ?? [];
        _primeiraCompetencia = _salvos.Keys.Order(StringComparer.Ordinal).FirstOrDefault();
    }

    public MesResolvido Resolver(string competencia)
    {
        Competencia.Validar(competencia);
        if (_cache.TryGetValue(competencia, out var emCache)) return emCache;

        // Antes do primeiro mês salvo não há de onde derivar
        if (_primeiraCompetencia is null || string.CompareOrdinal(competencia, _primeiraCompetencia) <= 0)
        {
            return _cache[competencia] = Montar(competencia, anterior: null);
        }

        // Caminha do primeiro mês salvo até o pedido (iterativo, sem recursão)
        MesResolvido? anteriorResolvido = null;
        var atual = _primeiraCompetencia;
        while (true)
        {
            if (!_cache.TryGetValue(atual, out var resolvido))
            {
                resolvido = _cache[atual] = Montar(atual, anteriorResolvido);
            }
            if (atual == competencia) return resolvido;

            anteriorResolvido = resolvido;
            atual = Competencia.Deslocar(atual, 1);
        }
    }

    private MesResolvido Montar(string competencia, MesResolvido? anterior) =>
        MontarSemOcultas(competencia, anterior) with
        {
            CategoriasOcultas = _ocultas.Where(o => o.ValeEm(competencia)).Select(o => o.Categoria).ToHashSet(),
            Recebido = _compartilhamentos?.Recebido(competencia),
            CompartilhadoCom = _compartilhamentos?.MostradoPara(competencia),
        };

    private MesResolvido MontarSemOcultas(string competencia, MesResolvido? anterior)
    {
        var saldoAnteriorCalculado = anterior?.SaldoParaProximoMes ?? 0m;

        if (_salvos.TryGetValue(competencia, out var salvo))
        {
            // Se o usuário informou quanto sobrou na conta, isso vale no lugar do cálculo automático
            var saldoAnterior = salvo.SaldoAnteriorInformado ?? saldoAnteriorCalculado;
            return new MesResolvido(
                competencia,
                Salvo: true,
                salvo.Salario,
                salvo.ReservaDesejada,
                salvo.PercentualCompartilhado,
                saldoAnterior,
                salvo.Lancamentos.Select(LancamentoResolvido.De).ToList(),
                SaldoAnteriorInformadoPeloUsuario: salvo.SaldoAnteriorInformado.HasValue,
                Nota: salvo.Nota);
        }

        return new MesResolvido(
            competencia,
            Salvo: false,
            Salario: 0m,
            ReservaDesejada: anterior?.ReservaDesejada ?? MesFinanceiro.ReservaPadrao,
            PercentualCompartilhado: anterior?.PercentualCompartilhado ?? MesFinanceiro.PercentualCompartilhadoPadrao,
            saldoAnteriorCalculado,
            DerivarLancamentos(competencia, anterior));
    }

    private static List<LancamentoResolvido> DerivarLancamentos(string competencia, MesResolvido? anterior)
    {
        if (anterior is null) return [];

        LancamentoResolvido[] Copiar(IEnumerable<LancamentoResolvido> lancamentos) =>
            lancamentos.Select(l => Continuar(l, competencia)).OfType<LancamentoResolvido>().ToArray();

        // Recorrentes primeiro, depois as parcelas em aberto
        return
        [
            .. Copiar(anterior.Lancamentos.Where(l => !l.TemParcelaSeguinte)),
            .. Copiar(anterior.Lancamentos.Where(l => l.TemParcelaSeguinte)),
        ];
    }

    /// <summary>
    /// Como o lançamento continua no mês seguinte, com ID derivado e mesmo dia do mês (inclusive os itens de grupos):
    /// parcela em aberto vira a próxima; gasto fixo ou compartilhado marcado como recorrente é repetido (e continua recorrente).
    /// Nulo = não continua: nenhuma categoria copia sem parcela em aberto ou sem essa marcação.
    /// </summary>
    public static LancamentoResolvido? Continuar(LancamentoResolvido l, string competencia)
    {
        var repete = l.Recorrente && l.Categoria is CategoriaLancamento.GastoFixo or CategoriaLancamento.Compartilhado;
        if (!l.TemParcelaSeguinte && !repete) return null;

        return l with
        {
            Id = IdDerivado(competencia, l.Id),
            // O local é o da compra original
            Local = null,
            Data = Competencia.MesmoDiaEm(l.Data, competencia),
            ParcelaAtual = l.TemParcelaSeguinte ? l.ParcelaAtual + 1 : l.ParcelaAtual,
            Itens = l.Itens
                .Select(i => i with { Id = IdDerivado(competencia, i.Id), Data = Competencia.MesmoDiaEm(i.Data, competencia) })
                .ToList(),
        };
    }

    /// <summary>
    /// ID determinístico para lançamentos derivados: o front recebe o mesmo ID antes e depois
    /// de o mês ser salvo, então pode editar/excluir um lançamento de um mês ainda não salvo.
    /// </summary>
    public static Guid IdDerivado(string competencia, Guid idOriginal)
    {
        var bytes = MD5.HashData(Encoding.UTF8.GetBytes($"{competencia}:{idOriginal}"));
        return new Guid(bytes);
    }
}
