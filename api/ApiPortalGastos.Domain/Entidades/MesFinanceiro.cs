using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>
/// Mês salvo de um usuário. Meses que nunca foram editados não existem no banco:
/// são derivados do mês anterior (ver ResolvedorDeMeses na camada Application).
/// </summary>
public class MesFinanceiro : EntityBase
{
    public const decimal ReservaPadrao = 400m;
    public const decimal PercentualCompartilhadoPadrao = 60m;

    private readonly List<Lancamento> _lancamentos = [];

    // EF Core
    private MesFinanceiro() { }

    public MesFinanceiro(
        Guid usuarioId, string competencia, decimal salario, decimal reservaDesejada,
        decimal percentualCompartilhado = PercentualCompartilhadoPadrao)
    {
        UsuarioId = usuarioId;
        Competencia = Domain.Competencia.Validar(competencia);
        DefinirSalario(salario);
        DefinirReserva(reservaDesejada);
        DefinirPercentualCompartilhado(percentualCompartilhado);
    }

    public Guid UsuarioId { get; private set; }
    public string Competencia { get; private set; } = null!;
    public decimal Salario { get; private set; }
    /// <summary>"Sobra em conta": quanto deve ficar na conta para o mês seguinte.</summary>
    public decimal ReservaDesejada { get; private set; }
    /// <summary>Parte do usuário (0–100%) nos gastos compartilhados; o resto é da outra pessoa.</summary>
    public decimal PercentualCompartilhado { get; private set; }
    /// <summary>
    /// Quanto sobrou na conta no mês anterior, informado pelo usuário (ex.: ao configurar o salário de
    /// um mês novo). Quando preenchido, substitui o saldo anterior que seria calculado automaticamente
    /// a partir do mês anterior (ver ResolvedorDeMeses). Nulo = usa o cálculo automático, como sempre.
    /// </summary>
    public decimal? SaldoAnteriorInformado { get; private set; }

    public const int NotaTamanhoMaximo = 1000;

    /// <summary>Anotação livre do usuário sobre o mês (lembrete, ex.: "Pagar IPVA dia 10"). Não entra em nenhum cálculo.</summary>
    public string? Nota { get; private set; }

    public IReadOnlyCollection<Lancamento> Lancamentos => _lancamentos;

    public void DefinirSalario(decimal salario)
    {
        if (salario < 0) throw new RegraDeNegocioException("O salário não pode ser negativo.");
        Salario = salario;
    }

    public void DefinirReserva(decimal reserva)
    {
        if (reserva < 0) throw new RegraDeNegocioException("A reserva não pode ser negativa.");
        ReservaDesejada = reserva;
    }

    public void DefinirPercentualCompartilhado(decimal percentual)
    {
        if (percentual is < 0 or > 100) throw new RegraDeNegocioException("A sua parte nos gastos compartilhados deve estar entre 0% e 100%.");
        PercentualCompartilhado = percentual;
    }

    /// <summary>Informa (ou corrige) quanto sobrou na conta no mês anterior. Nulo volta a usar o cálculo automático.</summary>
    public void DefinirSaldoAnteriorInformado(decimal? saldoAnterior) => SaldoAnteriorInformado = saldoAnterior;

    /// <summary>Define a anotação do mês. Vazio (ou só espaços) apaga a anotação.</summary>
    public void DefinirNota(string? nota)
    {
        var tratada = nota?.Trim();
        if (string.IsNullOrEmpty(tratada))
        {
            Nota = null;
            return;
        }
        if (tratada.Length > NotaTamanhoMaximo)
        {
            throw new RegraDeNegocioException($"A anotação pode ter no máximo {NotaTamanhoMaximo} caracteres.");
        }
        Nota = tratada;
    }

    /// <param name="id">Informado ao materializar um mês derivado, para manter o mesmo ID que o front já recebeu.</param>
    public Lancamento AdicionarLancamento(CategoriaLancamento categoria, DadosLancamento dados, Guid? id = null)
    {
        var lancamento = new Lancamento(id, Id, Competencia, categoria, dados);
        _lancamentos.Add(lancamento);
        return lancamento;
    }

    /// <param name="categoria">Vazia = continua na mesma categoria.</param>
    public Lancamento AtualizarLancamento(Guid lancamentoId, DadosLancamento dados, CategoriaLancamento? categoria = null)
    {
        var lancamento = ObterLancamento(lancamentoId);
        lancamento.Atualizar(Competencia, categoria ?? lancamento.Categoria, dados);
        return lancamento;
    }

    public void RemoverLancamento(Guid lancamentoId) => _lancamentos.Remove(ObterLancamento(lancamentoId));

    public decimal TotalDe(CategoriaLancamento categoria) =>
        _lancamentos.Where(l => l.Categoria == categoria).Sum(l => l.Valor);

    private Lancamento ObterLancamento(Guid lancamentoId) =>
        _lancamentos.FirstOrDefault(l => l.Id == lancamentoId)
        ?? throw new NaoEncontradoException("Lançamento não encontrado neste mês.");
}
