using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades.Enum;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

/// <summary>Baixar o backup e restaurar tem que devolver a conta igual, sem perder nada pelo caminho.</summary>
public class BackupCompletoTests
{
    private readonly Ambiente _origem = new();
    private readonly Ambiente _destino = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private static MesService Meses(Ambiente amb) => new(amb.NovoContexto());

    private async Task RestaurarNoDestinoAsync(bool substituir = false)
    {
        var arquivo = await new BackupService(_origem.NovoContexto()).ExportarAsync(_origem.UsuarioId, _ct);
        await new BackupService(_destino.NovoContexto()).ImportarAsync(_destino.UsuarioId, arquivo, substituir, _ct);
    }

    [Fact]
    public async Task Saldo_anterior_informado_volta_do_backup()
    {
        await Meses(_origem).AtualizarAsync(_origem.UsuarioId, "2026-10", new AtualizarMesRequest(5000, 400), _ct);
        await Meses(_origem).AtualizarAsync(_origem.UsuarioId, "2026-11",
            new AtualizarMesRequest(5000, 400, SaldoAnteriorInformado: 1234.56m), _ct);

        await RestaurarNoDestinoAsync();

        var outubro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-10", _ct);
        var novembro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-11", _ct);
        Assert.False(outubro.SaldoAnteriorInformado);
        Assert.True(novembro.SaldoAnteriorInformado);
        Assert.Equal(1234.56m, novembro.SaldoAnterior);
        Assert.Equal(6234.56m, novembro.Totais.Saldo);
    }

    [Fact]
    public async Task Anotacao_do_mes_volta_do_backup()
    {
        await Meses(_origem).AtualizarAsync(_origem.UsuarioId, "2026-10",
            new AtualizarMesRequest(5000, 400, Nota: "Pagar IPVA dia 10"), _ct);

        await RestaurarNoDestinoAsync();

        Assert.Equal("Pagar IPVA dia 10", (await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-10", _ct)).Nota);
    }

    [Fact]
    public async Task Categorias_escondidas_voltam_do_backup_substituindo_as_da_conta()
    {
        await Meses(_origem).AdicionarLancamentoAsync(_origem.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.Pix, "Academia", 100, new DateOnly(2026, 10, 3), null, null, null), _ct);
        await Meses(_origem).OcultarCategoriaAsync(_origem.UsuarioId, "2026-10", CategoriaLancamento.Pix, _ct);
        await Meses(_origem).OcultarCategoriaAsync(_origem.UsuarioId, "2026-11", CategoriaLancamento.GastoExtra, _ct);
        // A conta de destino já escondia uma categoria em comum (outro mês) e uma que não está no backup
        await Meses(_destino).OcultarCategoriaAsync(_destino.UsuarioId, "2026-01", CategoriaLancamento.Pix, _ct);
        await Meses(_destino).OcultarCategoriaAsync(_destino.UsuarioId, "2026-01", CategoriaLancamento.Receita, _ct);

        await RestaurarNoDestinoAsync();

        var setembro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-09", _ct);
        var outubro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-10", _ct);
        var novembro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-11", _ct);
        Assert.Empty(setembro.CategoriasOcultas);
        Assert.Equal(CategoriaLancamento.Pix, Assert.Single(outubro.CategoriasOcultas));
        Assert.Equal(0, outubro.Totais.Gastos);
        Assert.Equal(2, novembro.CategoriasOcultas.Count);
        Assert.Contains(CategoriaLancamento.GastoExtra, novembro.CategoriasOcultas);
    }

    [Fact]
    public async Task Nomes_aprendidos_na_conciliacao_voltam_do_backup_com_a_tag()
    {
        var tag = await new TagService(_origem.NovoContexto()).CriarAsync(_origem.UsuarioId, new TagRequest("Transporte"), _ct);
        await new ApelidoService(_origem.NovoContexto()).SalvarAsync(_origem.UsuarioId,
            new ApelidoRequest("UBER *TRIP 123", "Uber", CategoriaLancamento.CartaoCredito, tag.Id), _ct);
        await new ApelidoService(_origem.NovoContexto()).SalvarAsync(_origem.UsuarioId, new ApelidoRequest("PGTO FATURA", Ignorar: true), _ct);
        // Mesma loja já aprendida no destino, com outro nome
        await new ApelidoService(_destino.NovoContexto()).SalvarAsync(_destino.UsuarioId, new ApelidoRequest("UBER *TRIP 9", "Corridas"), _ct);

        await RestaurarNoDestinoAsync();

        var apelidos = await new ApelidoService(_destino.NovoContexto()).ListarAsync(_destino.UsuarioId, _ct);
        Assert.Equal(2, apelidos.Count);
        var uber = apelidos.Single(a => a.NomeNoApp == "Uber");
        Assert.Equal(CategoriaLancamento.CartaoCredito, uber.Categoria);
        Assert.False(uber.Ignorar);
        await using var db = _destino.NovoContexto();
        Assert.Equal("Transporte", (await db.Tags.SingleAsync(t => t.Id == uber.TagId)).Nome);
        Assert.True(apelidos.Single(a => a.Descricao == "PGTO FATURA").Ignorar);
    }

    [Fact]
    public async Task Cartao_removido_volta_do_backup_com_o_nome_e_continua_removido()
    {
        var cartao = await new CartaoService(_origem.NovoContexto()).CriarAsync(_origem.UsuarioId, new CartaoRequest("Santander", 3000, 12), _ct);
        await Meses(_origem).AdicionarLancamentoAsync(_origem.UsuarioId, "2026-10",
            new NovoLancamentoRequest(CategoriaLancamento.CartaoCredito, "Fone", 100, new DateOnly(2026, 10, 3), cartao.Id, null, null), _ct);
        await new CartaoService(_origem.NovoContexto()).RemoverAsync(_origem.UsuarioId, cartao.Id, _ct);

        await RestaurarNoDestinoAsync();

        await using var db = _destino.NovoContexto();
        var restaurado = await db.Cartoes.SingleAsync(c => c.UsuarioId == _destino.UsuarioId);
        Assert.Equal("Santander", restaurado.Nome);
        Assert.Equal(3000, restaurado.Limite);
        Assert.False(restaurado.Ativo);
        var outubro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-10", _ct);
        Assert.Equal(restaurado.Id, Assert.Single(outubro.Lancamentos).CartaoId);
    }

    [Fact]
    public async Task Backup_antigo_sem_esses_campos_mantem_o_que_a_conta_ja_tem()
    {
        await Meses(_destino).OcultarCategoriaAsync(_destino.UsuarioId, "2026-01", CategoriaLancamento.Pix, _ct);
        await new ApelidoService(_destino.NovoContexto()).SalvarAsync(_destino.UsuarioId, new ApelidoRequest("UBER *TRIP", "Uber"), _ct);
        var antigo = new BackupArquivo
        {
            App = "portal-de-gastos",
            Data = new EstadoBackup { MonthlyData = new() { ["2026-10"] = new MesBackup { Month = "2026-10", Salary = 5000, TargetReserve = 400 } } },
        };

        await new BackupService(_destino.NovoContexto()).ImportarAsync(_destino.UsuarioId, antigo, false, _ct);

        var outubro = await Meses(_destino).ObterAsync(_destino.UsuarioId, "2026-10", _ct);
        Assert.Single(outubro.CategoriasOcultas);
        Assert.False(outubro.SaldoAnteriorInformado);
        Assert.Single(await new ApelidoService(_destino.NovoContexto()).ListarAsync(_destino.UsuarioId, _ct));
    }
}
