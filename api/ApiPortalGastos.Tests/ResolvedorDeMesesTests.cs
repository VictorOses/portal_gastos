using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Tests;

public class ResolvedorDeMesesTests
{
    private static readonly Guid Usuario = Guid.NewGuid();
    private static readonly Guid Cartao = Guid.NewGuid();

    /// <summary>Outubro: salário 5000, aluguel 1000 (dia 10), TV 300 em 1/3 (dia 31), freela 200.</summary>
    private static MesFinanceiro Outubro(decimal salario = 5000)
    {
        var mes = new MesFinanceiro(Usuario, "2026-10", salario, 400);
        mes.AdicionarLancamento(CategoriaLancamento.GastoFixo, new DadosLancamento("Aluguel", 1000, new DateOnly(2026, 10, 10), Recorrente: true));
        mes.AdicionarLancamento(CategoriaLancamento.CartaoCredito, new DadosLancamento("TV", 300, new DateOnly(2026, 10, 31), Cartao, 1, 3));
        mes.AdicionarLancamento(CategoriaLancamento.Receita, new DadosLancamento("Freela", 200, new DateOnly(2026, 10, 5)));
        return mes;
    }

    [Fact]
    public void Primeiro_mes_salvo_nao_tem_saldo_anterior()
    {
        var resolvido = new ResolvedorDeMeses([Outubro()]).Resolver("2026-10");

        Assert.True(resolvido.Salvo);
        Assert.Equal(0, resolvido.SaldoAnterior);
        Assert.Equal(5200, resolvido.Totais.Receita);
        Assert.Equal(1300, resolvido.Totais.Gastos);
        Assert.Equal(3900, resolvido.Totais.Saldo);
    }

    [Fact]
    public void Mes_nao_salvo_herda_fixos_parcelas_reserva_e_saldo()
    {
        var novembro = new ResolvedorDeMeses([Outubro()]).Resolver("2026-11");

        Assert.False(novembro.Salvo);
        Assert.Equal(0, novembro.Salario);
        Assert.Equal(400, novembro.ReservaDesejada);
        Assert.Equal(400, novembro.SaldoAnterior); // saldo próprio 3900 > reserva 400
        Assert.Collection(novembro.Lancamentos,
            l => { Assert.Equal("Aluguel", l.Descricao); Assert.Equal(new DateOnly(2026, 11, 10), l.Data); },
            l => { Assert.Equal("TV", l.Descricao); Assert.Equal(2, l.ParcelaAtual); Assert.Equal(new DateOnly(2026, 11, 30), l.Data); });
    }

    [Fact]
    public void Pular_meses_sem_editar_nao_perde_nada()
    {
        var resolvedor = new ResolvedorDeMeses([Outubro()]);

        var dezembro = resolvedor.Resolver("2026-12");
        Assert.Equal(["Aluguel", "TV"], dezembro.Lancamentos.Select(l => l.Descricao));
        Assert.Equal(3, dezembro.Lancamentos.Single(l => l.Descricao == "TV").ParcelaAtual);

        var janeiro = resolvedor.Resolver("2027-01");
        Assert.Equal(["Aluguel"], janeiro.Lancamentos.Select(l => l.Descricao)); // parcelas terminaram
    }

    [Fact]
    public void Ids_derivados_sao_deterministicos()
    {
        var outubro = Outubro();
        var a = new ResolvedorDeMeses([outubro]).Resolver("2026-12").Lancamentos.Select(l => l.Id).ToList();
        var b = new ResolvedorDeMeses([outubro]).Resolver("2026-12").Lancamentos.Select(l => l.Id).ToList();
        Assert.Equal(a, b);
        Assert.DoesNotContain(a, id => outubro.Lancamentos.Any(l => l.Id == id));
    }

    [Fact]
    public void Editar_mes_passado_atualiza_saldo_dos_seguintes()
    {
        var novembroSalvo = new MesFinanceiro(Usuario, "2026-11", 4000, 400);

        var antes = new ResolvedorDeMeses([Outubro(5000), novembroSalvo]).Resolver("2026-11");
        var depois = new ResolvedorDeMeses([Outubro(1000), novembroSalvo]).Resolver("2026-11");

        Assert.Equal(400, antes.SaldoAnterior);
        Assert.Equal(-100, depois.SaldoAnterior); // 1000 + 200 - 1300
    }

    [Fact]
    public void Meses_antes_do_primeiro_salvo_ficam_vazios()
    {
        var setembro = new ResolvedorDeMeses([Outubro()]).Resolver("2026-09");

        Assert.Empty(setembro.Lancamentos);
        Assert.Equal(MesFinanceiro.ReservaPadrao, setembro.ReservaDesejada);
        Assert.Equal(0, setembro.SaldoAnterior);
    }

    [Fact]
    public void Sem_nenhum_mes_salvo_tudo_comeca_vazio()
    {
        var mes = new ResolvedorDeMeses([]).Resolver("2030-01");
        Assert.Empty(mes.Lancamentos);
        Assert.Equal(0, mes.Totais.Saldo);
    }
}
