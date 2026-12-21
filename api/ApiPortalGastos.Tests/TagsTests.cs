using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

public class TagsTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private TagService Tags() => new(_amb.NovoContexto());
    private MesService Meses() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Fixo(string descricao, Guid? tagId, IReadOnlyList<ItemLancamentoRequest>? itens = null) =>
        new(CategoriaLancamento.GastoFixo, descricao, 100, new DateOnly(2026, 10, 5), null, null, null, itens, Recorrente: true, TagId: tagId);

    [Fact]
    public async Task Conta_nova_comeca_com_as_tags_sugeridas()
    {
        var auth = new AuthService(_amb.NovoContexto(), new HasherFalso(), new GeradorDeTokenFalso());
        var conta = await auth.RegistrarAsync(new RegistrarRequest("Nova", "nova@exemplo.com", "segredo1"), _ct);

        var tags = await Tags().ListarAsync(conta.Usuario.Id, _ct);

        Assert.Equal(Tag.Sugestoes.Order(), tags.Select(t => t.Nome).Order());
        Assert.All(tags, t => Assert.True(t.Ativa));
    }

    [Fact]
    public async Task Historico_traz_o_uso_mais_recente_so_de_tags_ativas_do_proprio_usuario()
    {
        var mercado = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Mercado"), _ct);
        var lazer = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Lazer"), _ct);
        var antiga = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Antiga"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Padaria", mercado.Id), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Cinema", antiga.Id), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Sem tag", null), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-11", Fixo("PADARIA", lazer.Id) with { Data = new DateOnly(2026, 11, 20) }, _ct);
        await Tags().RemoverAsync(_amb.UsuarioId, antiga.Id, _ct);

        var uso = Assert.Single(await Tags().HistoricoAsync(_amb.UsuarioId, _ct));

        Assert.Equal(new TagUsadaDto("PADARIA", lazer.Id), uso);
        Assert.Empty(await Tags().HistoricoAsync(Guid.NewGuid(), _ct));
    }

    [Fact]
    public async Task Criar_renomear_excluir_e_restaurar()
    {
        var tag = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("  Viagem "), _ct);
        Assert.Equal("Viagem", tag.Nome);

        await Assert.ThrowsAsync<ConflitoException>(() => Tags().CriarAsync(_amb.UsuarioId, new TagRequest("viagem"), _ct));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Tags().CriarAsync(_amb.UsuarioId, new TagRequest(new string('x', 31)), _ct));

        Assert.Equal("Férias", (await Tags().RenomearAsync(_amb.UsuarioId, tag.Id, new TagRequest("Férias"), _ct)).Nome);

        await Tags().RemoverAsync(_amb.UsuarioId, tag.Id, _ct);
        Assert.False(Assert.Single(await Tags().ListarAsync(_amb.UsuarioId, _ct)).Ativa); // continua na lista, inativa

        // Com a excluída, o nome fica livre; restaurar então conflita
        var outra = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Férias"), _ct);
        await Assert.ThrowsAsync<ConflitoException>(() => Tags().RestaurarAsync(_amb.UsuarioId, tag.Id, _ct));
        await Tags().RemoverAsync(_amb.UsuarioId, outra.Id, _ct);
        Assert.True((await Tags().RestaurarAsync(_amb.UsuarioId, tag.Id, _ct)).Ativa);
    }

    [Fact]
    public async Task Lancamento_e_itens_guardam_a_tag_e_ela_e_copiada_para_o_mes_seguinte()
    {
        var mercado = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Mercado"), _ct);
        var lazer = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Lazer"), _ct);

        var outubro = await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Compras", mercado.Id,
        [
            new ItemLancamentoRequest("Feira", 40, new DateOnly(2026, 10, 5)),
            new ItemLancamentoRequest("Cinema", 60, new DateOnly(2026, 10, 6), lazer.Id),
        ]), _ct);

        var lancamento = Assert.Single(outubro.Lancamentos);
        Assert.Equal(mercado.Id, lancamento.TagId);
        Assert.Equal([null, lazer.Id], lancamento.Itens.Select(i => i.TagId));

        // Gasto fixo derivado mantém as tags
        var novembro = Assert.Single((await Meses().ObterAsync(_amb.UsuarioId, "2026-11", _ct)).Lancamentos);
        Assert.Equal(mercado.Id, novembro.TagId);
        Assert.Equal([null, lazer.Id], novembro.Itens.Select(i => i.TagId));
    }

    [Fact]
    public async Task Tag_de_outro_usuario_ou_excluida_nao_pode_ser_escolhida()
    {
        var deOutro = new Tag(Guid.NewGuid(), "Alheia");
        await using (var db = _amb.NovoContexto())
        {
            db.Tags.Add(deOutro);
            await db.SaveChangesAsync();
        }
        await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Aluguel", deOutro.Id), _ct));

        var casa = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Casa"), _ct);
        var mes = await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Aluguel", casa.Id), _ct);
        await Tags().RemoverAsync(_amb.UsuarioId, casa.Id, _ct);

        // Excluída: não vale para lançamento novo, mas editar um que já a tinha mantém a tag
        await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Luz", casa.Id), _ct));
        var aluguel = Assert.Single(mes.Lancamentos);
        var editado = await Meses().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", aluguel.Id,
            new AtualizarLancamentoRequest("Aluguel novo", 120, aluguel.Data, null, null, null, TagId: casa.Id), _ct);
        Assert.Equal(casa.Id, Assert.Single(editado.Lancamentos).TagId);
    }

    [Fact]
    public async Task Backup_leva_e_traz_as_tags()
    {
        var mercado = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Mercado"), _ct);
        var antiga = await Tags().CriarAsync(_amb.UsuarioId, new TagRequest("Antiga"), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Feira", antiga.Id), _ct);
        await Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Compras", mercado.Id), _ct);
        await Tags().RemoverAsync(_amb.UsuarioId, antiga.Id, _ct);

        var exportado = await new BackupService(_amb.NovoContexto()).ExportarAsync(_amb.UsuarioId, _ct);
        Assert.Equal(2, exportado.Data!.Tags!.Count);

        // Importa em outra conta
        var outra = new Ambiente();
        await new BackupService(outra.NovoContexto()).ImportarAsync(outra.UsuarioId, exportado, false, _ct);

        await using var db = outra.NovoContexto();
        var tags = await db.Tags.Where(t => t.UsuarioId == outra.UsuarioId).ToListAsync();
        Assert.True(tags.Single(t => t.Nome == "Mercado").Ativa);
        Assert.False(tags.Single(t => t.Nome == "Antiga").Ativa);
        var lancamentos = await db.Lancamentos.ToListAsync();
        Assert.Equal(tags.Single(t => t.Nome == "Mercado").Id, lancamentos.Single(l => l.Descricao == "Compras").TagId);
        Assert.Equal(tags.Single(t => t.Nome == "Antiga").Id, lancamentos.Single(l => l.Descricao == "Feira").TagId);
    }
}
