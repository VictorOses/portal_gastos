using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

public class CategoriasOcultasTests
{
    private static readonly Guid Usuario = Guid.NewGuid();
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    /// <summary>Outubro: salário 5000, aluguel 1000, TV 300 no crédito em 1/3, freela 200.</summary>
    private static MesFinanceiro Outubro()
    {
        var mes = new MesFinanceiro(Usuario, "2026-10", 5000, 400);
        mes.AdicionarLancamento(CategoriaLancamento.GastoFixo, new DadosLancamento("Aluguel", 1000, new DateOnly(2026, 10, 10), Recorrente: true));
        mes.AdicionarLancamento(CategoriaLancamento.CartaoCredito, new DadosLancamento("TV", 300, new DateOnly(2026, 10, 31), Guid.NewGuid(), 1, 3));
        mes.AdicionarLancamento(CategoriaLancamento.Receita, new DadosLancamento("Freela", 200, new DateOnly(2026, 10, 5)));
        return mes;
    }

    private MesService Servico() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Fixo(decimal valor, string data) =>
        new(CategoriaLancamento.GastoFixo, "Aluguel", valor, DateOnly.Parse(data), null, null, null, Recorrente: true);

    [Fact]
    public void Categoria_escondida_para_de_contar_so_a_partir_do_mes_escolhido()
    {
        var resolvedor = new ResolvedorDeMeses([Outubro()], [new CategoriaOculta(Usuario, CategoriaLancamento.CartaoCredito, "2026-11")]);

        var outubro = resolvedor.Resolver("2026-10");
        Assert.Empty(outubro.CategoriasOcultas);
        Assert.Equal(300, outubro.Totais.Cartao);
        Assert.Equal(1300, outubro.Totais.Gastos);

        // Novembro: a parcela continua sendo copiada (fica guardada), mas não conta
        var novembro = resolvedor.Resolver("2026-11");
        Assert.Contains(CategoriaLancamento.CartaoCredito, novembro.CategoriasOcultas);
        Assert.Contains(novembro.Lancamentos, l => l.Descricao == "TV" && l.ParcelaAtual == 2);
        Assert.Equal(0, novembro.Totais.Cartao);
        Assert.Equal(1000, novembro.Totais.Gastos);
        Assert.Equal(400 - 1000, novembro.Totais.Saldo);
    }

    [Fact]
    public void Entradas_escondidas_param_de_contar_mas_o_salario_continua()
    {
        var outubro = new ResolvedorDeMeses([Outubro()], [new CategoriaOculta(Usuario, CategoriaLancamento.Receita, "2026-10")])
            .Resolver("2026-10");

        Assert.Equal(5000, outubro.Totais.Receita);
        Assert.Equal(3700, outubro.Totais.Saldo);
    }

    [Fact]
    public void Compartilhados_escondidos_nao_entram_na_sua_parte()
    {
        var mes = new MesFinanceiro(Usuario, "2026-10", 5000, 400);
        mes.AdicionarLancamento(CategoriaLancamento.Compartilhado, new DadosLancamento("Mercado", 1000, new DateOnly(2026, 10, 3)));

        var outubro = new ResolvedorDeMeses([mes], [new CategoriaOculta(Usuario, CategoriaLancamento.Compartilhado, "2026-10")])
            .Resolver("2026-10");

        Assert.Equal(0, outubro.Totais.Compartilhados);
        Assert.Equal(0, outubro.Totais.MinhaParteCompartilhados);
        Assert.Equal(0, outubro.Totais.Gastos);
    }

    [Fact]
    public void Competencia_invalida_e_recusada()
    {
        Assert.Throws<RegraDeNegocioException>(() => new CategoriaOculta(Usuario, CategoriaLancamento.Pix, "2026-13"));
        Assert.Throws<RegraDeNegocioException>(() => new CategoriaOculta(Usuario, (CategoriaLancamento)99, "2026-10"));
    }

    [Fact]
    public async Task Esconder_e_mostrar_pelo_servico()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo(1500, "2026-10-05"), _ct);

        var novembro = await Servico().OcultarCategoriaAsync(_amb.UsuarioId, "2026-11", CategoriaLancamento.GastoFixo, _ct);
        Assert.Equal([CategoriaLancamento.GastoFixo], novembro.CategoriasOcultas);
        Assert.Single(novembro.Lancamentos); // guardado
        Assert.Equal(0, novembro.Totais.Fixos);
        Assert.Equal(0, novembro.Totais.Gastos);

        var outubro = await Servico().ObterAsync(_amb.UsuarioId, "2026-10", _ct);
        Assert.Empty(outubro.CategoriasOcultas);
        Assert.Equal(1500, outubro.Totais.Fixos);

        // Esconder de novo em outro mês só muda o início
        await Servico().OcultarCategoriaAsync(_amb.UsuarioId, "2026-12", CategoriaLancamento.GastoFixo, _ct);
        Assert.Equal(1500, (await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct)).Totais.Fixos);
        Assert.Single(_amb.NovoContexto().CategoriasOcultas);

        var mostrado = await Servico().MostrarCategoriaAsync(_amb.UsuarioId, "2026-12", CategoriaLancamento.GastoFixo, _ct);
        Assert.Empty(mostrado.CategoriasOcultas);
        Assert.Equal(1500, mostrado.Totais.Fixos);
        Assert.Empty(_amb.NovoContexto().CategoriasOcultas);
    }

    [Fact]
    public async Task Categoria_escondida_nao_conta_no_uso_do_cartao()
    {
        var cartao = await new CartaoService(_amb.NovoContexto())
            .CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 5000, 10), _ct);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, "TV", 300, new DateOnly(2026, 10, 3), cartao.Id, null, null), _ct);

        var mes = await Servico().OcultarCategoriaAsync(_amb.UsuarioId, "2026-10", CategoriaLancamento.CartaoCredito, _ct);

        Assert.Equal(0, mes.UsoCartoes[cartao.Id]);
    }
}
