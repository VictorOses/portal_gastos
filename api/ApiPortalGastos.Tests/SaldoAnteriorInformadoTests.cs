using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Tests;

public class SaldoAnteriorInformadoTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    [Fact]
    public async Task Informar_saldo_anterior_substitui_o_calculo_automatico()
    {
        // Outubro: salário 5000, aluguel 1000 → sobra 4000, mas a reserva (400) é o que normalmente carregaria
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(5000, null), _ct);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Aluguel", 1000, new DateOnly(2026, 10, 10), null, null, null), _ct);

        var automatico = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.Equal(400, automatico.SaldoAnterior);
        Assert.False(automatico.SaldoAnteriorInformado);

        // Usuário diz que na vida real sobraram R$ 850 na conta
        var novembro = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-11",
            new AtualizarMesRequest(null, null, null, SaldoAnteriorInformado: 850), _ct);

        Assert.True(novembro.Salvo);
        Assert.Equal(850, novembro.SaldoAnterior);
        Assert.True(novembro.SaldoAnteriorInformado);
        Assert.Equal(850, novembro.Totais.Receita); // sem salário/entradas em novembro ainda
    }

    [Fact]
    public async Task Saldo_informado_pode_ser_corrigido_depois_e_propaga_para_o_mes_seguinte()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, SaldoAnteriorInformado: 100), _ct);
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(1000, null), _ct);

        var novembroAntes = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.Equal(400, novembroAntes.SaldoAnterior); // outubro sobrou 1100, acima da reserva de 400

        // Corrige o valor informado em outubro
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, SaldoAnteriorInformado: 300), _ct);
        var outubro = await Servico().ObterAsync(_amb.UsuarioId, "2026-10", _ct);
        Assert.Equal(300, outubro.SaldoAnterior);
        Assert.Equal(1300, outubro.Totais.Receita); // 1000 salário + 300 informado

        // Novembro continua igual: o que carrega pro mês seguinte vem do próprio saldo de outubro, não do informado
        var novembroDepois = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.Equal(400, novembroDepois.SaldoAnterior);
    }
}
