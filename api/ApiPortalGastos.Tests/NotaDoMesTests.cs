using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

public class NotaDoMesTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    [Fact]
    public async Task Definir_e_atualizar_a_nota_do_mes()
    {
        var mes = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, Nota: "Pagar IPVA dia 10"), _ct);
        Assert.Equal("Pagar IPVA dia 10", mes.Nota);

        var atualizado = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, Nota: "Pagar IPVA dia 15 (adiado)"), _ct);
        Assert.Equal("Pagar IPVA dia 15 (adiado)", atualizado.Nota);
    }

    [Fact]
    public async Task Nota_vazia_apaga_a_anotacao()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, Nota: "Lembrete"), _ct);

        var limpo = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, Nota: ""), _ct);
        Assert.Null(limpo.Nota);
    }

    [Fact]
    public async Task Nao_informar_nota_nao_altera_a_existente()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, Nota: "Lembrete"), _ct);

        var mes = await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(5000, null), _ct);
        Assert.Equal("Lembrete", mes.Nota);
    }

    [Fact]
    public async Task Nota_nao_e_copiada_para_o_mes_seguinte()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10",
            new AtualizarMesRequest(null, null, null, Nota: "Só de outubro"), _ct);

        var novembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.Null(novembro.Nota);
    }

    [Fact]
    public void Nota_maior_que_o_limite_e_recusada()
    {
        var mes = new MesFinanceiro(Guid.NewGuid(), "2026-10", 0, 400);
        Assert.Throws<RegraDeNegocioException>(() => mes.DefinirNota(new string('a', MesFinanceiro.NotaTamanhoMaximo + 1)));
    }
}
