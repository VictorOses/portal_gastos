using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

public class MesServiceTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private MesService Servico() => new(_amb.NovoContexto());

    private static NovoLancamentoRequest Fixo(string descricao, decimal valor, string data) =>
        new(CategoriaLancamento.GastoFixo, descricao, valor, DateOnly.Parse(data), null, null, null, Recorrente: true);

    [Fact]
    public async Task Mes_nunca_editado_nao_e_gravado_ao_consultar()
    {
        var mes = await Servico().ObterAsync(_amb.UsuarioId, "2026-10", _ct);

        Assert.False(mes.Salvo);
        Assert.Equal(400, mes.ReservaDesejada);
        Assert.Equal(0, await _amb.NovoContexto().Meses.CountAsync());
    }

    [Fact]
    public async Task Adicionar_lancamento_salva_o_mes_e_recalcula_totais()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-10", new AtualizarMesRequest(5000, null), _ct);
        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Aluguel", 1500, "2026-10-05"), _ct);

        Assert.True(mes.Salvo);
        Assert.Equal(1500, mes.Totais.Fixos);
        Assert.Equal(3500, mes.Totais.Saldo);
        Assert.Single(mes.Lancamentos);
    }

    [Fact]
    public async Task Editar_lancamento_de_mes_derivado_materializa_com_os_mesmos_ids()
    {
        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Aluguel", 1500, "2026-10-05"), _ct);

        // Dezembro nunca foi salvo: o aluguel vem derivado (passando por novembro)
        var dezembro = await Servico().ObterAsync(_amb.UsuarioId, "2026-12", _ct);
        var aluguelDerivado = Assert.Single(dezembro.Lancamentos);

        var editado = await Servico().AtualizarLancamentoAsync(_amb.UsuarioId, "2026-12", aluguelDerivado.Id,
            new AtualizarLancamentoRequest("Aluguel reajustado", 1600, new DateOnly(2026, 12, 5), null, null, null, Recorrente: true), _ct);

        Assert.True(editado.Salvo);
        var aluguel = Assert.Single(editado.Lancamentos);
        Assert.Equal(aluguelDerivado.Id, aluguel.Id);
        Assert.Equal(1600, aluguel.Valor);

        // Outubro continua intacto e janeiro passa a derivar de dezembro
        var janeiro = await Servico().ObterAsync(_amb.UsuarioId, "2027-01", _ct);
        Assert.Equal("Aluguel reajustado", Assert.Single(janeiro.Lancamentos).Descricao);
    }

    [Fact]
    public async Task Remover_e_desfazer_lancamento()
    {
        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Luz", 200, "2026-10-10"), _ct);
        var id = mes.Lancamentos.Single().Id;

        var semLuz = await Servico().RemoverLancamentoAsync(_amb.UsuarioId, "2026-10", id, _ct);
        Assert.Empty(semLuz.Lancamentos);

        await Assert.ThrowsAsync<NaoEncontradoException>(() =>
            Servico().RemoverLancamentoAsync(_amb.UsuarioId, "2026-10", id, _ct));
    }

    [Fact]
    public async Task Credito_exige_cartao_ativo_do_proprio_usuario()
    {
        var semCartao = new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, "TV", 300, new DateOnly(2026, 10, 1), null, 1, 3);
        var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", semCartao, _ct));
        Assert.Contains("cartão", ex.Message);

        var cartaoDeOutro = semCartao with { CartaoId = Guid.NewGuid() };
        await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", cartaoDeOutro, _ct));
    }

    [Fact]
    public async Task Uso_do_cartao_soma_gastos_vinculados()
    {
        var cartao = await new CartaoService(_amb.NovoContexto())
            .CriarAsync(_amb.UsuarioId, new CartaoRequest("Nubank", 1000, 5), _ct);

        await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, "TV", 300, new DateOnly(2026, 10, 1), cartao.Id, 1, 3), _ct);
        var mes = await Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.GastoExtra, "Mercado", 50, new DateOnly(2026, 10, 2), cartao.Id, null, null), _ct);

        Assert.Equal(350, mes.UsoCartoes[cartao.Id]);
    }

    [Fact]
    public async Task Data_fora_do_mes_e_rejeitada()
    {
        var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AdicionarLancamentoAsync(_amb.UsuarioId, "2026-10", Fixo("Luz", 200, "2026-11-01"), _ct));
        Assert.Contains("dentro do mês", ex.Message);
    }

    [Fact]
    public async Task Historico_ignora_meses_iniciais_sem_movimento()
    {
        await Servico().AtualizarAsync(_amb.UsuarioId, "2026-09", new AtualizarMesRequest(3000, null), _ct);

        var historico = await Servico().HistoricoAsync(_amb.UsuarioId, "2026-10", 6, _ct);

        Assert.Equal(["2026-09", "2026-10"], historico.Select(h => h.Competencia));
    }

    [Theory]
    [InlineData("2026-13")]
    [InlineData("1999-12")]
    [InlineData("9999-01")]
    public async Task Competencia_invalida_e_rejeitada(string competencia)
    {
        await Assert.ThrowsAsync<RegraDeNegocioException>(() => Servico().ObterAsync(_amb.UsuarioId, competencia, _ct));
    }
}

public class AuthServiceTests
{
    private readonly Ambiente _amb = new();

    private AuthService Servico() => new(_amb.NovoContexto(), new HasherFalso(), new GeradorDeTokenFalso());

    [Fact]
    public async Task Registrar_e_entrar()
    {
        await Servico().RegistrarAsync(new RegistrarRequest("Victor", "  Novo@Exemplo.com ", "segredo1"), default);

        var login = await Servico().LoginAsync(new LoginRequest("novo@exemplo.com", "segredo1"), default);

        Assert.Equal("novo@exemplo.com", login.Usuario.Email);
        Assert.False(string.IsNullOrEmpty(login.Token));
    }

    [Fact]
    public async Task Email_repetido_e_senha_errada()
    {
        await Assert.ThrowsAsync<ConflitoException>(() =>
            Servico().RegistrarAsync(new RegistrarRequest("Outro", "teste@exemplo.com", "segredo1"), default));

        await Servico().RegistrarAsync(new RegistrarRequest("Victor", "v@exemplo.com", "segredo1"), default);
        var ex = await Assert.ThrowsAsync<NaoAutorizadoException>(() =>
            Servico().LoginAsync(new LoginRequest("v@exemplo.com", "errada"), default));
        Assert.Equal("E-mail ou senha incorretos.", ex.Message);
    }

    [Fact]
    public async Task Altera_senha_com_sucesso()
    {
        var registrado = await Servico().RegistrarAsync(new RegistrarRequest("Victor", "senha@exemplo.com", "segredo1"), default);

        await Servico().AlterarSenhaAsync(registrado.Usuario.Id, new AlterarSenhaRequest("segredo1", "segredo2"), default);

        await Assert.ThrowsAsync<NaoAutorizadoException>(() =>
            Servico().LoginAsync(new LoginRequest("senha@exemplo.com", "segredo1"), default));

        var login = await Servico().LoginAsync(new LoginRequest("senha@exemplo.com", "segredo2"), default);
        Assert.Equal("senha@exemplo.com", login.Usuario.Email);
    }

    [Fact]
    public async Task Nao_altera_senha_com_senha_atual_incorreta()
    {
        var registrado = await Servico().RegistrarAsync(new RegistrarRequest("Victor", "senha2@exemplo.com", "segredo1"), default);

        var ex = await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AlterarSenhaAsync(registrado.Usuario.Id, new AlterarSenhaRequest("errada", "segredo2"), default));
        Assert.Equal("Senha atual incorreta.", ex.Message);
    }

    [Fact]
    public async Task Nao_altera_senha_igual_a_atual()
    {
        var registrado = await Servico().RegistrarAsync(new RegistrarRequest("Victor", "senha3@exemplo.com", "segredo1"), default);

        await Assert.ThrowsAsync<RegraDeNegocioException>(() =>
            Servico().AlterarSenhaAsync(registrado.Usuario.Id, new AlterarSenhaRequest("segredo1", "segredo1"), default));
    }
}

public class BackupServiceTests
{
    private readonly Ambiente _amb = new();

    /// <summary>Formato real do localStorage do front, incluindo dados "antigos".</summary>
    private static BackupArquivo BackupDoFront() => new()
    {
        App = "portal-de-gastos",
        Version = 1,
        Data = new EstadoBackup
        {
            Cards = [new CartaoBackup { Id = "1", Name = "Nubank", Limit = 5000, ClosingDay = 5 }],
            MonthlyData = new()
            {
                ["2026-09"] = new MesBackup
                {
                    Month = "2026-09", Salary = 5000, TargetReserve = 400,
                    Transactions =
                    [
                        new() { Id = "a", Description = "Aluguel", Value = 1500, Date = "2026-09-05", Category = "fixed" },
                        new() { Id = "b", Description = "TV", Value = 300, Date = "2026-09-20T15:00:00.000Z", Category = "credit", CardId = "1", CurrentInstallment = 1, TotalInstallments = 3 },
                        // Cartão excluído no front
                        new() { Id = "c", Description = "Fone", Value = 100, Date = "2026-09-21T12:00:00.000Z", Category = "credit", CardId = "cartao-apagado" },
                        // Versão antiga do front permitia valor 0
                        new() { Id = "d", Description = "Teste", Value = 0, Date = "2026-09-22", Category = "pix" },
                        // Data fora do mês (versão antiga gravava "hoje")
                        new() { Id = "e", Description = "Freela", Value = 200, Date = "2026-10-03T12:00:00.000Z", Category = "income" },
                    ],
                },
            },
        },
    };

    [Fact]
    public async Task Importa_backup_do_front_preservando_dados_antigos()
    {
        var resultado = await new BackupService(_amb.NovoContexto()).ImportarAsync(_amb.UsuarioId, BackupDoFront(), false, default);

        Assert.Equal(1, resultado.Meses);
        Assert.Equal(4, resultado.Lancamentos);
        Assert.Equal(1, resultado.Cartoes);
        Assert.Contains(resultado.Ignorados, i => i.Contains("Teste"));

        var mes = await new MesService(_amb.NovoContexto()).ObterAsync(_amb.UsuarioId, "2026-09", default);
        Assert.Equal(5200, mes.Totais.Receita);
        Assert.Equal(new DateOnly(2026, 9, 3), mes.Lancamentos.Single(l => l.Descricao == "Freela").Data);

        var fone = mes.Lancamentos.Single(l => l.Descricao == "Fone");
        Assert.NotNull(fone.CartaoId);
        Assert.DoesNotContain(fone.CartaoId!.Value, mes.UsoCartoes.Keys); // "Cartão removido" fica inativo

        // Outubro deriva do backup importado
        var outubro = await new MesService(_amb.NovoContexto()).ObterAsync(_amb.UsuarioId, "2026-10", default);
        Assert.Equal(2, outubro.Lancamentos.Single(l => l.Descricao == "TV").ParcelaAtual);
    }

    [Fact]
    public async Task Nao_substitui_dados_sem_confirmacao()
    {
        await new MesService(_amb.NovoContexto()).AtualizarAsync(_amb.UsuarioId, "2026-01", new AtualizarMesRequest(100, null), default);

        await Assert.ThrowsAsync<ConflitoException>(() =>
            new BackupService(_amb.NovoContexto()).ImportarAsync(_amb.UsuarioId, BackupDoFront(), false, default));
    }

    [Fact]
    public async Task Exporta_no_formato_do_front()
    {
        await new BackupService(_amb.NovoContexto()).ImportarAsync(_amb.UsuarioId, BackupDoFront(), false, default);

        var exportado = await new BackupService(_amb.NovoContexto()).ExportarAsync(_amb.UsuarioId, default);

        Assert.Equal("portal-de-gastos", exportado.App);
        var setembro = exportado.Data!.MonthlyData["2026-09"];
        Assert.Contains(setembro.Transactions, t => t.Category == "credit" && t.Date == "2026-09-20");
        // O cartão removido também vai, marcado como inativo
        Assert.Equal(2, exportado.Data.Cards.Count);
        Assert.Single(exportado.Data.Cards, c => c.Active != false);
    }
}
