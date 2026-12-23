using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ApiPortalGastos.Tests;

/// <summary>Dividir gastos: o dono é o usuário do Ambiente ("Teste") e quem vê é Marina.</summary>
public class CompartilhamentoTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;
    private readonly Relogio _relogio = new() { Agora = new DateTimeOffset(2026, 10, 15, 12, 0, 0, TimeSpan.Zero) };
    private readonly Guid _marina;
    private Guid Dono => _amb.UsuarioId;

    public CompartilhamentoTests() => _marina = CriarUsuario("Marina Costa", "marina@exemplo.com");

    private sealed class Relogio : TimeProvider
    {
        public DateTimeOffset Agora { get; set; }
        public override DateTimeOffset GetUtcNow() => Agora;
    }

    private Guid CriarUsuario(string nome, string email, bool administrador = false)
    {
        using var db = _amb.NovoContexto();
        var usuario = new Usuario(nome, email, "hash", administrador);
        db.Usuarios.Add(usuario);
        db.SaveChanges();
        return usuario.Id;
    }

    private CompartilhamentoService Servico() => new(_amb.NovoContexto(), _relogio);
    private MesService Meses() => new(_amb.NovoContexto());
    private BuscaService Busca() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Gasto(CategoriaLancamento categoria, string descricao, decimal valor, string data,
        bool recorrente = false, Guid? cartaoId = null, (int, int)? parcela = null, Guid? tagId = null, string? local = null, IReadOnlyList<ItemLancamentoRequest>? itens = null) =>
        new(categoria, descricao, valor, DateOnly.Parse(data), cartaoId, parcela?.Item1, parcela?.Item2, itens, recorrente, tagId, local);

    private async Task<MesDto> Lancar(Guid usuario, string mes, NovoLancamentoRequest request) =>
        await Meses().AdicionarLancamentoAsync(usuario, mes, request, _ct);

    private Task<MesDto> Mes(Guid usuario, string mes = "2026-10") => Meses().ObterAsync(usuario, mes, _ct);

    private async Task Ligar(Guid? dono = null, Guid? convidado = null)
    {
        var codigo = (await Servico().GerarCodigoAsync(dono ?? Dono, _ct)).Convite!.Codigo;
        await Servico().AceitarAsync(convidado ?? _marina, new(codigo), _ct);
    }

    // ---------- Código ----------

    [Fact]
    public async Task Codigo_tem_8_letras_sem_as_que_se_confundem_e_continua_na_tela()
    {
        var convite = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!;

        Assert.Matches("^[A-HJKMNP-Z2-9]{8}$", convite.Codigo);
        Assert.Equal(_relogio.Agora.UtcDateTime.AddHours(24), convite.ExpiraEm);
        Assert.Equal(convite, (await Servico().ObterAsync(Dono, _ct)).Convite);
        Assert.Null((await Servico().ObterAsync(_marina, _ct)).Convite);
    }

    [Fact]
    public async Task Aceita_o_codigo_com_hifen_e_em_minusculas()
    {
        var codigo = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;

        var previa = await Servico().ConferirAsync(_marina, new($" {codigo[..4]}-{codigo[4..]} ".ToLowerInvariant()), _ct);

        Assert.Equal("Teste", previa.Nome);
    }

    [Fact]
    public async Task Codigo_vale_uma_vez_so()
    {
        var codigo = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;
        await Servico().AceitarAsync(_marina, new(codigo), _ct);
        var outra = CriarUsuario("Bruna", "bruna@exemplo.com");

        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AceitarAsync(outra, new(codigo), _ct));
        await using var db = _amb.NovoContexto();
        Assert.Null((await db.Compartilhamentos.SingleAsync(_ct)).Codigo);
    }

    [Fact]
    public async Task Codigo_vence_em_24_horas()
    {
        var codigo = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;
        _relogio.Agora += TimeSpan.FromHours(24);

        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().ConferirAsync(_marina, new(codigo), _ct));
        Assert.Null((await Servico().ObterAsync(Dono, _ct)).Convite);
        // Um novo ocupa o lugar do vencido
        Assert.NotNull((await Servico().GerarCodigoAsync(Dono, _ct)).Convite);
    }

    [Fact]
    public async Task Gerar_de_novo_ou_cancelar_invalida_o_codigo_anterior()
    {
        var primeiro = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;
        var segundo = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AceitarAsync(_marina, new(primeiro), _ct));

        Assert.Null((await Servico().CancelarCodigoAsync(Dono, _ct)).Convite);
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AceitarAsync(_marina, new(segundo), _ct));
    }

    [Theory]
    [InlineData("AAAAAAAA")]
    [InlineData("curto")]
    [InlineData("")]
    public async Task Codigo_inexistente_e_recusado(string codigo) =>
        Assert.Contains("Código não encontrado", (await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().ConferirAsync(_marina, new(codigo), _ct))).Message);

    [Fact]
    public async Task Ninguem_aceita_o_proprio_codigo()
    {
        var codigo = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AceitarAsync(Dono, new(codigo), _ct));
    }

    [Fact]
    public async Task Uma_pessoa_por_vez_em_cada_direcao()
    {
        await Ligar();
        // Quem já mostra não gera outro código
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().GerarCodigoAsync(Dono, _ct));
        // Quem já vê não aceita outro
        var bruna = CriarUsuario("Bruna", "bruna@exemplo.com");
        var codigo = (await Servico().GerarCodigoAsync(bruna, _ct)).Convite!.Codigo;
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().AceitarAsync(_marina, new(codigo), _ct));
    }

    [Fact]
    public async Task Duas_pessoas_aceitando_o_mesmo_codigo_juntas_so_uma_fica()
    {
        await Servico().GerarCodigoAsync(Dono, _ct);
        await using var db1 = _amb.NovoContexto();
        await using var db2 = _amb.NovoContexto();
        (await db1.Compartilhamentos.SingleAsync(_ct)).Aceitar(_marina, "2026-10");
        (await db2.Compartilhamentos.SingleAsync(_ct)).Aceitar(CriarUsuario("Bruna", "bruna@exemplo.com"), "2026-10");

        await db1.SaveChangesAsync(_ct);
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => db2.SaveChangesAsync(_ct));
    }

    // ---------- Conferir ----------

    [Fact]
    public async Task Conferir_mostra_a_parte_e_os_gastos_que_podem_contar_em_dobro_sem_gravar_nada()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Condomínio", 650, "2026-10-10"));
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.GastoFixo, "condominio", 260, "2026-10-10"));
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Pix, "Academia", 90, "2026-10-03"));
        var codigo = (await Servico().GerarCodigoAsync(Dono, _ct)).Convite!.Codigo;

        var previa = await Servico().ConferirAsync(_marina, new(codigo), _ct);

        Assert.Equal(("2026-10", 40m, 650m, 260m), (previa.Competencia, previa.MeuPercentual, previa.Total, previa.MinhaParte));
        Assert.Equal(new GastoParecidoDto("condominio", 260), Assert.Single(previa.Parecidos));
        Assert.Null((await Mes(_marina)).Recebido);
        Assert.Equal(350, (await Mes(_marina)).Totais.Gastos);
    }

    // ---------- O que a outra pessoa vê e o saldo dela ----------

    [Fact]
    public async Task A_parte_da_outra_pessoa_conta_nos_gastos_dela_e_os_do_dono_nao_mudam()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Pix, "Só do dono", 77, "2026-10-06"));
        await Meses().AtualizarAsync(_marina, "2026-10", new AtualizarMesRequest(3000, null), _ct);
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Pix, "Presente", 100, "2026-10-07"));
        var antes = (await Mes(Dono)).Totais;

        await Ligar();

        var dela = await Mes(_marina);
        Assert.Equal(("Teste", 40m, 900m, 360m), (dela.Recebido!.DeQuem, dela.Recebido.MeuPercentual, dela.Recebido.Total, dela.Recebido.MinhaParte));
        Assert.Equal("Mercado", Assert.Single(dela.Recebido.Lancamentos).Descricao);
        Assert.Equal(460, dela.Totais.Gastos);
        Assert.Equal(2540, dela.Totais.Saldo);
        // Os lançamentos dela continuam sendo só os dela
        Assert.Equal("Presente", Assert.Single(dela.Lancamentos).Descricao);
        Assert.Equal(0, dela.Totais.Compartilhados);

        var dono = await Mes(Dono);
        Assert.Equal(antes, dono.Totais);
        Assert.Equal("Marina", dono.CompartilhadoCom);
        Assert.Null(dono.Recebido);
        Assert.Null(dela.CompartilhadoCom);
    }

    [Fact]
    public async Task Cartao_tag_e_local_nunca_saem_para_a_outra_pessoa()
    {
        var cartao = await new CartaoService(_amb.NovoContexto()).CriarAsync(Dono, new CartaoRequest("CartaoSecreto", 1000, 5), _ct);
        var tag = await new TagService(_amb.NovoContexto()).CriarAsync(Dono, new TagRequest("TagSecreta"), _ct);
        var dia = new DateOnly(2026, 10, 9);
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Jantar", 200, "2026-10-09", cartaoId: cartao.Id, tagId: tag.Id, local: "Rua Secreta, 10"));
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Casa", 0, "2026-10-09", itens: [new("Tapete", 50, dia, tag.Id, cartao.Id)]));
        await Ligar();

        var json = JsonSerializer.Serialize(await Mes(_marina)) + JsonSerializer.Serialize(await Busca().BuscarAsync(_marina, "jantar", "2026-10", "2026-10", _ct));

        Assert.Contains("Jantar", json);
        Assert.Contains("Tapete", json);
        foreach (var segredo in new[] { "Secret", cartao.Id.ToString(), tag.Id.ToString() }) Assert.DoesNotContain(segredo, json);
    }

    [Fact]
    public async Task A_outra_pessoa_nao_altera_nem_apaga_o_que_recebe()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Ligar();
        var id = (await Mes(_marina)).Recebido!.Lancamentos[0].Id;

        await Assert.ThrowsAsync<NaoEncontradoException>(() => Meses().AtualizarLancamentoAsync(_marina, "2026-10", id,
            new AtualizarLancamentoRequest("Mercado", 1, new DateOnly(2026, 10, 6), null, null, null), _ct));
        await Assert.ThrowsAnyAsync<Exception>(() => Meses().RemoverLancamentoAsync(_marina, "2026-10", id, _ct));

        Assert.Equal(900, (await Mes(Dono)).Totais.Compartilhados);
    }

    [Fact]
    public async Task O_que_o_dono_muda_aparece_para_a_outra_pessoa()
    {
        var mes = await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Ligar();

        await Meses().AtualizarAsync(Dono, "2026-10", new AtualizarMesRequest(null, null, 50), _ct);
        Assert.Equal(450, (await Mes(_marina)).Totais.Gastos);

        await Meses().RemoverLancamentoAsync(Dono, "2026-10", mes.Lancamentos[0].Id, _ct);
        Assert.Equal(0, (await Mes(_marina)).Totais.Gastos);
    }

    [Theory]
    [InlineData(33.33, 100.01)]
    [InlineData(60, 0.01)]
    [InlineData(50, 0.05)]
    [InlineData(0, 10)]
    [InlineData(100, 10)]
    public async Task As_duas_partes_sempre_somam_o_total(decimal percentual, decimal valor)
    {
        await Meses().AtualizarAsync(Dono, "2026-10", new AtualizarMesRequest(null, null, percentual), _ct);
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", valor, "2026-10-06"));
        await Ligar();

        Assert.Equal(valor, (await Mes(Dono)).Totais.MinhaParteCompartilhados + (await Mes(_marina)).Recebido!.MinhaParte);
    }

    [Fact]
    public async Task Vale_a_partir_do_mes_em_que_aceita_e_os_que_repetem_continuam_nos_seguintes()
    {
        await Lancar(Dono, "2026-09", Gasto(CategoriaLancamento.Compartilhado, "Condomínio", 600, "2026-09-10", recorrente: true));
        await Meses().AtualizarAsync(_marina, "2026-09", new AtualizarMesRequest(1000, 400), _ct);
        await Meses().AtualizarAsync(_marina, "2026-10", new AtualizarMesRequest(500, 400), _ct);
        await Ligar();

        Assert.Null((await Mes(_marina, "2026-09")).Recebido);
        Assert.Equal(0, (await Mes(_marina, "2026-09")).Totais.Gastos);
        Assert.Null((await Mes(Dono, "2026-09")).CompartilhadoCom);
        Assert.Equal(240, (await Mes(_marina, "2026-10")).Totais.Gastos);
        var novembro = await Mes(_marina, "2026-11");
        Assert.Equal(240, novembro.Totais.Gastos);
        // O que sobrou de outubro já desconta a parte dela: 500 - 240
        Assert.Equal(260, novembro.SaldoAnterior);

        var historico = await Meses().HistoricoAsync(_marina, "2026-10", 2, _ct);
        Assert.Equal([0m, 240m], historico.Select(h => h.Gastos));
    }

    [Fact]
    public async Task Alterar_um_mes_devolve_ele_ja_com_a_parte_recebida_e_nao_grava_nada_dela()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Condomínio", 600, "2026-10-10", recorrente: true));
        await Ligar();

        var mes = await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Pix, "Presente", 100, "2026-10-07"));
        Assert.Equal(340, mes.Totais.Gastos);

        await using var db = _amb.NovoContexto();
        var salvos = await db.Meses.Include(m => m.Lancamentos).Where(m => m.UsuarioId == _marina).ToListAsync(_ct);
        Assert.Equal("Presente", Assert.Single(salvos.SelectMany(m => m.Lancamentos)).Descricao);
        Assert.Equal(240, (await Meses().ResetarAsync(_marina, "2026-10", _ct)).Totais.Gastos);
    }

    [Fact]
    public async Task Esconder_a_secao_nao_tira_os_gastos_da_outra_pessoa()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Ligar();
        await Meses().OcultarCategoriaAsync(Dono, "2026-10", CategoriaLancamento.Compartilhado, _ct);
        await Meses().OcultarCategoriaAsync(_marina, "2026-10", CategoriaLancamento.Compartilhado, _ct);

        Assert.Equal(0, (await Mes(Dono)).Totais.Gastos);
        Assert.Equal(360, (await Mes(_marina)).Totais.Gastos);
    }

    [Fact]
    public async Task Os_dois_podem_mostrar_um_para_o_outro_sem_contar_o_proprio_de_volta()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 1000, "2026-10-06"));
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Luz", 100, "2026-10-08"));
        await Ligar();
        await Ligar(dono: _marina, convidado: Dono);

        var (dono, dela) = (await Mes(Dono), await Mes(_marina));
        Assert.Equal(640, dono.Totais.Gastos); // 600 + 40% de 100
        Assert.Equal(460, dela.Totais.Gastos); // 60 + 40% de 1000
        Assert.Equal("Luz", Assert.Single(dono.Recebido!.Lancamentos).Descricao);
        Assert.Equal("Mercado", Assert.Single(dela.Recebido!.Lancamentos).Descricao);
    }

    [Fact]
    public async Task Quem_nao_divide_com_ninguem_nao_ve_nada_de_ninguem()
    {
        var bruna = CriarUsuario("Bruna", "bruna@exemplo.com");
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Lancar(bruna, "2026-10", Gasto(CategoriaLancamento.Pix, "Dela", 50, "2026-10-06"));
        var antes = JsonSerializer.Serialize(await Mes(bruna));
        await Ligar();

        Assert.Equal(antes, JsonSerializer.Serialize(await Mes(bruna)));
        Assert.Empty((await Busca().BuscarAsync(bruna, "mercado", "2026-10", "2026-10", _ct)).Lancamentos);
        Assert.Equal(new CompartilhamentoDto(null, null, null), await Servico().ObterAsync(bruna, _ct));
    }

    // ---------- Busca, Dashboard e backup ----------

    [Fact]
    public async Task Busca_encontra_os_recebidos_pela_parte_dela_e_diz_de_quem_sao()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado do mês", 900, "2026-10-06"));
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Pix, "Mercado só do dono", 77, "2026-10-06"));
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Pix, "Mercado dela", 10, "2026-10-08"));
        await Ligar();

        var tudo = await Busca().BuscarAsync(_marina, "mercado", "2026-09", "2026-10", _ct);
        Assert.Equal(370, tudo.Total);
        Assert.Equal([null, "Teste"], tudo.Lancamentos.Select(l => l.DeQuem));

        var categoria = await Busca().FiltrarAsync(_marina, "", "2026-10", "2026-10", CategoriaLancamento.Compartilhado, null, _ct);
        Assert.Equal("Mercado do mês", Assert.Single(categoria.Lancamentos).Descricao);
        Assert.Empty((await Busca().FiltrarAsync(_marina, "", "2026-10", "2026-10", null, Guid.NewGuid(), _ct)).Lancamentos);
    }

    [Fact]
    public async Task Numeros_do_dashboard_incluem_a_parte_recebida()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Lancar(_marina, "2026-09", Gasto(CategoriaLancamento.Pix, "Antes", 100, "2026-09-06"));
        await Ligar();

        var insights = await new InsightsService(_amb.NovoContexto()).ObterAsync(_marina, "2026-10", _ct);

        Assert.Equal(360, insights.Tendencia!.GastosAtual);
        Assert.Equal(360, insights.CategoriasVariacao.Single(c => c.Categoria == CategoriaLancamento.Compartilhado).ValorAtual);
        Assert.Equal(360, insights.EvolucaoPorCategoria[^1].Compartilhados);
        Assert.Equal(("Sem tag", 360m), (Assert.Single(insights.GastosPorTag).TagNome, insights.GastosPorTag[0].Valor));
        Assert.Equal("Mercado", Assert.Single(insights.MaioresGastos).Descricao);
    }

    [Fact]
    public async Task Backup_nao_leva_os_gastos_da_outra_conta()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "MercadoDoDono", 900, "2026-10-06"));
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Pix, "Dela", 10, "2026-10-08"));
        await Ligar();

        var json = JsonSerializer.Serialize(await new BackupService(_amb.NovoContexto()).ExportarAsync(_marina, _ct));

        Assert.Contains("Dela", json);
        Assert.DoesNotContain("MercadoDoDono", json);
    }

    // ---------- Parar ----------

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Qualquer_um_dos_dois_para_e_os_meses_anteriores_ficam(bool peloDono)
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Condomínio", 600, "2026-10-10", recorrente: true));
        await Ligar();
        _relogio.Agora = new DateTimeOffset(2026, 12, 5, 12, 0, 0, TimeSpan.Zero);

        if (peloDono) await Servico().PararDeMostrarAsync(Dono, _ct);
        else await Servico().PararDeVerAsync(_marina, _ct);

        Assert.Equal(240, (await Mes(_marina, "2026-11")).Totais.Gastos);
        Assert.Null((await Mes(_marina, "2026-12")).Recebido);
        Assert.Equal(0, (await Mes(_marina, "2026-12")).Totais.Gastos);
        Assert.Equal("Marina", (await Mes(Dono, "2026-11")).CompartilhadoCom);
        Assert.Null((await Mes(Dono, "2026-12")).CompartilhadoCom);
        Assert.Null((await Servico().ObterAsync(Dono, _ct)).MostrandoPara);
        Assert.Null((await Servico().ObterAsync(_marina, _ct)).Vendo);

        // Dá para dividir de novo, e os meses antigos continuam
        await Ligar();
        Assert.Equal(new PessoaCompartilhandoDto("Teste", "2026-12"), (await Servico().ObterAsync(_marina, _ct)).Vendo);
        Assert.Equal([240m, 240m], [(await Mes(_marina, "2026-11")).Totais.Gastos, (await Mes(_marina, "2026-12")).Totais.Gastos]);
    }

    [Fact]
    public async Task Parar_no_mesmo_mes_desfaz_tudo()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Ligar();
        await Servico().PararDeVerAsync(_marina, _ct);

        Assert.Equal(0, (await Mes(_marina)).Totais.Gastos);
        await using var db = _amb.NovoContexto();
        Assert.Empty(await db.Compartilhamentos.ToListAsync(_ct));
    }

    [Fact]
    public async Task Ultima_noite_do_mes_ainda_conta_no_mes_que_acaba()
    {
        // 31/10 às 22h em Brasília já é 01/11 em UTC
        _relogio.Agora = new DateTimeOffset(2026, 11, 1, 1, 0, 0, TimeSpan.Zero);
        await Ligar();
        Assert.Equal("2026-10", (await Servico().ObterAsync(_marina, _ct)).Vendo!.Desde);
    }

    [Fact]
    public async Task Excluir_uma_das_contas_desfaz_a_ligacao_sem_tocar_na_outra()
    {
        await Lancar(Dono, "2026-10", Gasto(CategoriaLancamento.Compartilhado, "Mercado", 900, "2026-10-06"));
        await Lancar(_marina, "2026-10", Gasto(CategoriaLancamento.Pix, "Dela", 10, "2026-10-08"));
        await Ligar();
        await Ligar(dono: _marina, convidado: Dono);
        var admin = CriarUsuario("Admin", "admin@exemplo.com", administrador: true);

        var db = _amb.NovoContexto();
        await new UsuarioAdminService(db, new HasherFalso(), new AdministradoresConfig(null), new AuthService(db, new HasherFalso(), new GeradorDeTokenFalso()))
            .ExcluirAsync(admin, Dono, _ct);

        var dela = await Mes(_marina);
        Assert.Equal((10m, null, null), (dela.Totais.Gastos, dela.Recebido, dela.CompartilhadoCom));
        await using var depois = _amb.NovoContexto();
        Assert.Empty(await depois.Compartilhamentos.ToListAsync(_ct));
    }
}

/// <summary>O contrato que o front espera e a proteção das rotas.</summary>
public class CompartilhamentoHttpTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<HttpClient> EntrarAsync(string nome)
    {
        var client = factory.CreateClient();
        var email = $"{Guid.NewGuid():N}@exemplo.com";
        using (var scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AuthService>().RegistrarAsync(new RegistrarRequest(nome, email, "123456"), CancellationToken.None);
        }
        (await client.PostAsJsonAsync("/api/auth/login", new { email, senha = "123456" })).EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<JsonElement> Json(HttpResponseMessage resposta)
    {
        resposta.EnsureSuccessStatusCode();
        return await resposta.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task Fluxo_completo_no_formato_do_front()
    {
        var (dono, marina) = (await EntrarAsync("Rafael Lima"), await EntrarAsync("Marina Costa"));
        var mes = DateTime.UtcNow.AddHours(-3).ToString("yyyy-MM");
        await Json(await dono.PostAsJsonAsync($"/api/meses/{mes}/lancamentos", new { categoria = "Compartilhado", descricao = "Mercado", valor = 100, data = $"{mes}-01" }));

        var codigo = (await Json(await dono.PostAsync("/api/compartilhamento/codigo", null))).GetProperty("convite").GetProperty("codigo").GetString();
        var previa = await Json(await marina.PostAsJsonAsync("/api/compartilhamento/conferir", new { codigo }));
        Assert.Equal("Rafael", previa.GetProperty("nome").GetString());
        Assert.Equal(40, previa.GetProperty("minhaParte").GetDecimal());

        var situacao = await Json(await marina.PostAsJsonAsync("/api/compartilhamento/aceitar", new { codigo }));
        Assert.Equal(mes, situacao.GetProperty("vendo").GetProperty("desde").GetString());

        var recebido = (await marina.GetFromJsonAsync<JsonElement>($"/api/meses/{mes}")).GetProperty("recebido");
        Assert.Equal("Rafael", recebido.GetProperty("deQuem").GetString());
        Assert.Equal(["id", "descricao", "valor", "data", "parcelaAtual", "totalParcelas", "recorrente", "itens"],
            recebido.GetProperty("lancamentos")[0].EnumerateObject().Select(p => p.Name));
        Assert.Equal("Marina", (await dono.GetFromJsonAsync<JsonElement>($"/api/meses/{mes}")).GetProperty("compartilhadoCom").GetString());

        Assert.Equal(JsonValueKind.Null, (await Json(await dono.DeleteAsync("/api/compartilhamento/mostrando"))).GetProperty("mostrandoPara").ValueKind);
        Assert.Equal(JsonValueKind.Null, (await marina.GetFromJsonAsync<JsonElement>($"/api/meses/{mes}")).GetProperty("recebido").ValueKind);
    }

    [Fact]
    public async Task Exige_login_e_limita_as_tentativas_de_codigo()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync("/api/compartilhamento")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().PostAsJsonAsync("/api/compartilhamento/aceitar", new { codigo = "AAAAAAAA" })).StatusCode);

        var client = await EntrarAsync("Curioso");
        var respostas = new List<HttpStatusCode>();
        for (var i = 0; i < 11; i++) respostas.Add((await client.PostAsJsonAsync($"/api/compartilhamento/{(i % 2 == 0 ? "conferir" : "aceitar")}", new { codigo = "AAAAAAAA" })).StatusCode);
        Assert.All(respostas.Take(10), s => Assert.Equal(HttpStatusCode.BadRequest, s));
        Assert.Equal(HttpStatusCode.TooManyRequests, respostas[10]);
    }
}
