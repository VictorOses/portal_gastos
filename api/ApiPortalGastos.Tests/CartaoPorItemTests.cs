using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

/// <summary>Gasto fixo no cartão e grupos em que cada item pode ter o próprio cartão (vazio = o do grupo).</summary>
public class CartaoPorItemTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Meses() => new(_amb.NovoContexto());

    private async Task<Guid> CriarCartao(string nome, Guid? usuarioId = null) =>
        (await new CartaoService(_amb.NovoContexto()).CriarAsync(usuarioId ?? _amb.UsuarioId, new CartaoRequest(nome, 5000, 5), _ct)).Id;

    private Task RemoverCartao(Guid id) => new CartaoService(_amb.NovoContexto()).RemoverAsync(_amb.UsuarioId, id, _ct);

    private static ItemLancamentoRequest Item(string descricao, decimal valor, Guid? cartao = null, int dia = 5) =>
        new(descricao, valor, new DateOnly(2026, 10, dia), null, cartao);

    private static NovoLancamentoRequest Grupo(CategoriaLancamento categoria, Guid? cartao, params ItemLancamentoRequest[] itens) =>
        new(categoria, "Assinaturas", 0, new DateOnly(2026, 10, 5), cartao, null, null, itens,
            Recorrente: categoria is CategoriaLancamento.GastoFixo or CategoriaLancamento.Compartilhado);

    private Task<MesDto> Lancar(NovoLancamentoRequest request) => Meses().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", request, _ct);

    private static Dictionary<string, Guid?> CartoesDosItens(MesDto mes) =>
        mes.Lancamentos.Single().Itens.ToDictionary(i => i.Descricao, i => i.CartaoId);

    [Fact]
    public async Task Gasto_fixo_no_cartao_entra_no_uso_e_nao_muda_o_saldo()
    {
        var nubank = await CriarCartao("Nubank");
        var mes = await Lancar(new(CategoriaLancamento.GastoFixo, "Internet", 120, new DateOnly(2026, 10, 10), nubank, null, null));

        Assert.Equal(120, mes.UsoCartoes[nubank]);
        Assert.Equal((120m, 0m, 120m), (mes.Totais.Fixos, mes.Totais.Cartao, mes.Totais.Gastos));
    }

    [Theory]
    [InlineData(CategoriaLancamento.GastoFixo)]
    [InlineData(CategoriaLancamento.GastoExtra)]
    [InlineData(CategoriaLancamento.Compartilhado)]
    [InlineData(CategoriaLancamento.CartaoCredito)]
    public async Task Cada_item_soma_no_proprio_cartao_e_os_demais_no_do_grupo(CategoriaLancamento categoria)
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");

        var mes = await Lancar(Grupo(categoria, nubank, Item("Streaming", 40), Item("Música", 20), Item("Academia", 100, inter)));

        // Compartilhado também conta o valor cheio no cartão
        Assert.Equal((60m, 100m), (mes.UsoCartoes[nubank], mes.UsoCartoes[inter]));
        Assert.Equal(160, mes.Lancamentos.Single().Valor);
        Assert.Equal(new Dictionary<string, Guid?> { ["Streaming"] = null, ["Música"] = null, ["Academia"] = inter }, CartoesDosItens(mes));
    }

    [Fact]
    public async Task Grupo_sem_cartao_pode_ter_so_alguns_itens_no_cartao()
    {
        var nubank = await CriarCartao("Nubank");
        var mes = await Lancar(Grupo(CategoriaLancamento.GastoFixo, null, Item("Aluguel", 1500), Item("Internet", 120, nubank)));

        Assert.Equal(120, mes.UsoCartoes[nubank]);
        Assert.Equal(1620, mes.Totais.Fixos);
    }

    [Fact]
    public async Task Trocar_o_cartao_do_grupo_so_afeta_os_itens_sem_cartao_proprio()
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");
        var c6 = await CriarCartao("C6");
        var criado = (await Lancar(Grupo(CategoriaLancamento.GastoFixo, nubank, Item("Streaming", 40), Item("Academia", 100, inter)))).Lancamentos.Single();

        var mes = await Meses().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", criado.Id, new AtualizarLancamentoRequest(
            criado.Descricao, 0, criado.Data, c6, null, null, [Item("Streaming", 40), Item("Academia", 100, inter)], true), _ct);

        Assert.Equal((0m, 100m, 40m), (mes.UsoCartoes[nubank], mes.UsoCartoes[inter], mes.UsoCartoes[c6]));
    }

    [Fact]
    public async Task Categoria_escondida_nao_conta_no_uso_do_cartao_do_item()
    {
        var nubank = await CriarCartao("Nubank");
        await Lancar(Grupo(CategoriaLancamento.GastoFixo, null, Item("Internet", 120, nubank)));
        var mes = await Meses().OcultarCategoriaAsync(_amb.UsuarioId, "2026-10", CategoriaLancamento.GastoFixo, _ct);

        Assert.Equal(0, mes.UsoCartoes[nubank]);
    }

    [Fact]
    public async Task Item_so_aceita_cartao_ativo_do_proprio_usuario()
    {
        using var db = _amb.NovoContexto();
        var outro = new Usuario("Outro", "outro@exemplo.com", "hash");
        db.Usuarios.Add(outro);
        await db.SaveChangesAsync();
        var deOutro = await CriarCartao("Alheio", outro.Id);
        var removido = await CriarCartao("Antigo");
        await RemoverCartao(removido);

        foreach (var cartao in new[] { deOutro, removido, Guid.NewGuid() })
        {
            var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
                Lancar(Grupo(CategoriaLancamento.GastoFixo, null, Item("Internet", 120, cartao))));
            Assert.Equal("Cartão não encontrado.", ex.Message);
        }
    }

    [Fact]
    public async Task Item_pode_manter_o_cartao_que_foi_removido()
    {
        var antigo = await CriarCartao("Antigo");
        var criado = (await Lancar(Grupo(CategoriaLancamento.GastoFixo, null, Item("Internet", 120, antigo)))).Lancamentos.Single();
        await RemoverCartao(antigo);

        var mes = await Meses().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", criado.Id, new AtualizarLancamentoRequest(
            "Casa", 0, criado.Data, null, null, null, [Item("Internet", 130, antigo)], true), _ct);

        Assert.Equal(antigo, CartoesDosItens(mes)["Internet"]);
    }

    [Fact]
    public async Task Item_de_entrada_nao_aceita_cartao_e_credito_continua_exigindo_o_do_grupo()
    {
        var nubank = await CriarCartao("Nubank");

        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Lancar(Grupo(CategoriaLancamento.Receita, null, Item("Freela", 120, nubank))));
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Lancar(Grupo(CategoriaLancamento.CartaoCredito, null, Item("Livro", 120, nubank))));
    }

    [Fact]
    public async Task Mes_seguinte_copia_o_cartao_de_cada_item_antes_e_depois_de_salvo()
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");
        await Lancar(Grupo(CategoriaLancamento.GastoFixo, nubank, Item("Streaming", 40), Item("Academia", 100, inter)));

        var derivado = await Meses().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        var salvo = await Meses().AtualizarAsync(_amb.UsuarioId, "2026-11", new AtualizarMesRequest(5000, 400), _ct);

        foreach (var mes in new[] { derivado, salvo })
        {
            Assert.Equal(inter, CartoesDosItens(mes)["Academia"]);
            Assert.Null(CartoesDosItens(mes)["Streaming"]);
            Assert.Equal((40m, 100m), (mes.UsoCartoes[nubank], mes.UsoCartoes[inter]));
        }
    }

    [Fact]
    public async Task Trocar_o_cartao_de_um_item_chega_ao_mes_seguinte_salvo_mas_nao_a_copia_editada()
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");
        var criado = (await Lancar(Grupo(CategoriaLancamento.GastoFixo, null, Item("Internet", 120, nubank)))).Lancamentos.Single();
        await Meses().AtualizarAsync(_amb.UsuarioId, "2026-11", new AtualizarMesRequest(5000, 400), _ct);

        Task Trocar(Guid? cartao) => Meses().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-10", criado.Id, new AtualizarLancamentoRequest(
            criado.Descricao, 0, criado.Data, null, null, null, [Item("Internet", 120, cartao)], true), _ct);

        await Trocar(inter);
        var novembro = await Meses().ObterAsync(_amb.UsuarioId, "2026-11", _ct);
        Assert.Equal(inter, CartoesDosItens(novembro)["Internet"]);

        // Só o cartão do item mudou à mão: já basta para a cópia ser do usuário
        var copia = novembro.Lancamentos.Single();
        await Meses().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-11", copia.Id, new AtualizarLancamentoRequest(
            copia.Descricao, 0, copia.Data, null, null, null, [new("Internet", 120, copia.Data, null, nubank)], true), _ct);
        await Trocar(null);
        Assert.Equal(nubank, CartoesDosItens(await Meses().ObterAsync(_amb.UsuarioId, "2026-11", _ct))["Internet"]);
    }

    [Fact]
    public async Task Busca_separa_o_valor_encontrado_por_cartao()
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");
        await Lancar(Grupo(CategoriaLancamento.Compartilhado, nubank, Item("Streaming filme", 40), Item("Música", 20), Item("Academia filme", 100, inter)));

        async Task<BuscaLancamentoDto> Buscar(string termo) => Assert.Single((await new BuscaService(_amb.NovoContexto())
            .BuscarAsync(_amb.UsuarioId, termo, "2026-10", "2026-10", _ct)).Lancamentos);

        // Pelo nome do grupo: tudo, 60% de cada cartão
        var grupo = await Buscar("assinaturas");
        Assert.Equal([(nubank, 36m), (inter, 60m)], grupo.PorCartao.Select(c => (c.CartaoId, c.Valor)));
        Assert.Equal(["Academia filme"], grupo.PorCartao[1].Itens);

        // Por item: só os encontrados entram
        var itens = await Buscar("filme");
        Assert.Equal([(nubank, 24m), (inter, 60m)], itens.PorCartao.Select(c => (c.CartaoId, c.Valor)));
        Assert.Equal(["Streaming filme"], itens.PorCartao[0].Itens);
    }

    [Fact]
    public async Task Busca_de_gasto_sem_cartao_nao_traz_cartoes()
    {
        await Lancar(new(CategoriaLancamento.GastoFixo, "Aluguel", 1500, new DateOnly(2026, 10, 5), null, null, null));
        var r = await new BuscaService(_amb.NovoContexto()).BuscarAsync(_amb.UsuarioId, "aluguel", "2026-10", "2026-10", _ct);
        Assert.Empty(r.Lancamentos.Single().PorCartao);
    }

    [Fact]
    public async Task Backup_leva_o_cartao_dos_itens_e_aceita_arquivo_antigo()
    {
        var nubank = await CriarCartao("Nubank");
        var antigo = await CriarCartao("Antigo");
        await Lancar(Grupo(CategoriaLancamento.GastoFixo, nubank, Item("Streaming", 40), Item("Academia", 100, antigo)));
        await RemoverCartao(antigo);

        var arquivo = await new BackupService(_amb.NovoContexto()).ExportarAsync(_amb.UsuarioId, _ct);
        var destino = new Ambiente();
        await new BackupService(destino.NovoContexto()).ImportarAsync(destino.UsuarioId, arquivo, false, _ct);

        var mes = await new MesService(destino.NovoContexto()).ObterAsync(destino.UsuarioId, "2026-10", _ct);
        using var db = destino.NovoContexto();
        Assert.Equal("Antigo", db.Cartoes.Single(c => c.Id == CartoesDosItens(mes)["Academia"]).Nome);
        Assert.Null(CartoesDosItens(mes)["Streaming"]);
        Assert.Equal(40, Assert.Single(mes.UsoCartoes).Value);

        // Arquivo de antes deste campo: itens seguem o cartão do grupo
        foreach (var item in arquivo.Data!.MonthlyData["2026-10"].Transactions.Single().Items!) item.CardId = null;
        await new BackupService(destino.NovoContexto()).ImportarAsync(destino.UsuarioId, arquivo, true, _ct);
        mes = await new MesService(destino.NovoContexto()).ObterAsync(destino.UsuarioId, "2026-10", _ct);
        Assert.Equal(140, Assert.Single(mes.UsoCartoes).Value);
    }

    // ---------- Conferência de fatura ----------

    private async Task<ResultadoConciliacao> Conferir(Guid cartao, params LinhaFatura[] linhas)
    {
        using var db = _amb.NovoContexto();
        var meses = Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.Include(db.Meses, "Lancamentos.Itens").ToList();
        var mes = new ApiPortalGastos.Application.Financas.ResolvedorDeMeses(meses).Resolver("2026-10");
        await Task.CompletedTask;
        return ConciliadorDeFatura.Conciliar(linhas, cartao, mes.Lancamentos, []);
    }

    private static LinhaFatura Linha(int numero, string descricao, decimal valor) =>
        new(numero, new DateOnly(2026, 10, 5), descricao, valor, TipoLinhaFatura.Compra);

    [Fact]
    public async Task Fatura_compara_cada_item_com_o_cartao_dele()
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");
        await Lancar(Grupo(CategoriaLancamento.GastoFixo, nubank, Item("Streaming", 40), Item("Academia", 100, inter)));

        var doInter = await Conferir(inter, Linha(1, "Academia", 100));
        Assert.Equal(SituacaoConciliacao.Encontrada, doInter.Linhas.Single().Situacao);
        // O item do outro cartão não aparece como "só no app"
        Assert.Empty(doInter.SoNoApp);

        var doNubank = await Conferir(nubank);
        Assert.Equal("Streaming", Assert.Single(doNubank.SoNoApp).Lancamento.Descricao);
    }

    [Fact]
    public async Task Total_do_grupo_na_fatura_usa_so_a_parte_do_cartao()
    {
        var nubank = await CriarCartao("Nubank");
        var inter = await CriarCartao("Inter");
        await Lancar(new(CategoriaLancamento.GastoExtra, "Uber", 0, new DateOnly(2026, 10, 5), nubank, null, null,
            [Item("Corridas da semana", 30), Item("Corridas do mês", 20), Item("Viagem", 200, inter)]));

        // 24 + 26 = 50, que é o que o grupo tem no Nubank (o total do grupo é 250)
        var certo = await Conferir(nubank, Linha(1, "Uber", 24), Linha(2, "Uber", 26));
        var grupo = Assert.Single(certo.Grupos);
        Assert.Equal((TipoGrupo.Consolidado, 50m, 0m), (grupo.Tipo, grupo.TotalNoApp, grupo.Diferenca));
        Assert.Empty(certo.SoNoApp);

        var falta = await Conferir(nubank, Linha(1, "Uber", 24), Linha(2, "Uber", 33));
        Assert.Equal((TipoGrupo.Parcial, 7m), (falta.Grupos.Single().Tipo, falta.Grupos.Single().Diferenca));
    }
}
