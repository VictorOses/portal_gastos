using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Tests;

/// <summary>Gasto fixo segue o mesmo padrão de compartilhado: só repete pro mês seguinte se marcado.</summary>
public class GastoFixoRecorrenteTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    [Fact]
    public async Task Gasto_fixo_sem_marcar_recorrente_nao_e_copiado()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Presente único", 200, new DateOnly(2026, 10, 10), null, null, null), _ct);

        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.Empty(novembro.Lancamentos);
    }

    [Fact]
    public async Task Gasto_fixo_marcado_recorrente_e_copiado_todo_mes()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoFixo, "Aluguel", 1000, new DateOnly(2026, 10, 10), null, null, null, Recorrente: true), _ct);

        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        var dezembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-12", _ct);
        Assert.Equal("Aluguel", Assert.Single(novembro.Lancamentos).Descricao);
        Assert.Equal("Aluguel", Assert.Single(dezembro.Lancamentos).Descricao);
    }
}
