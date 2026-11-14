using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Tests;

public class ResetarMesTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    [Fact]
    public async Task Apagar_mes_salvo_volta_a_derivar_do_mes_anterior()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(5000, null), _ct);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Aluguel", 1000, new DateOnly(2026, 10, 10), null, null, null, Recorrente: true), _ct);

        var novembroSalvo = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-11",
            new AtualizarMesRequest(2000, null), _ct);
        Assert.True(novembroSalvo.Salvo);
        Assert.Single(novembroSalvo.Lancamentos); // aluguel copiado de outubro

        var resetado = await Servico().ResetarAsync(_amb.UsuarioId, "2026-11", _ct);

        Assert.False(resetado.Salvo);
        Assert.Equal(0, resetado.Salario); // volta a não ter salário próprio
        Assert.Single(resetado.Lancamentos); // continua derivando o aluguel de outubro

        var novamente = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.False(novamente.Salvo);
    }

    [Fact]
    public async Task Apagar_mes_nao_salvo_nao_faz_nada()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(3000, null), _ct);

        var resultado = await Servico().ResetarAsync(_amb.UsuarioId, "2026-11", _ct);

        Assert.False(resultado.Salvo);
        Assert.Equal(0, resultado.Salario); // salário não é copiado entre meses; novembro continua sem salário próprio
    }

    [Fact]
    public async Task Apagar_mes_do_meio_da_cadeia_propaga_para_o_mes_seguinte()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(5000, null), _ct);
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-11", new AtualizarMesRequest(300, null), _ct);
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-11",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Internet", 200, new DateOnly(2026, 11, 10), null, null, null), _ct);

        var dezembroAntes = await Servico().ObterAsync(_amb.UsuarioId, "2026-12", _ct);
        Assert.Equal(100, dezembroAntes.SaldoAnterior); // min(300-200, 400) gerado pelo próprio novembro

        await Servico().ResetarAsync(_amb.UsuarioId, "2026-11", _ct);

        var dezembroDepois = await Servico().ObterAsync(_amb.UsuarioId, "2026-12", _ct);
        Assert.Equal(0, dezembroDepois.SaldoAnterior); // novembro voltou a derivar de outubro (sem salário/gasto próprios)
    }
}
