using System.Net;
using System.Net.Http.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas.Captura;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace ApiPortalGastos.Tests;

/// <summary>Leitura da notificação do banco. Textos e lojas fictícios.</summary>
public class LeitorDeNotificacaoBancariaTests
{
    private const string Frase =
        "Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO               SAO PAULO     BRA, foi aprovada.";

    [Fact]
    public void Le_valor_data_hora_cartao_e_so_a_primeira_coluna_da_loja()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(Frase);

        Assert.NotNull(compra);
        Assert.Equal("LOJA EXEMPLO", compra.Loja);
        Assert.Equal(9.99m, compra.Valor);
        Assert.Equal(new DateOnly(2026, 12, 15), compra.Data);
        Assert.Equal(new TimeOnly(13, 24), compra.Hora);
        Assert.Equal("1234", compra.FinalDoCartao);
    }

    [Fact]
    public void Com_espacos_reduzidos_tira_so_o_pais_do_fim()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO SAO PAULO BRA, foi aprovada.");

        Assert.Equal("LOJA EXEMPLO SAO PAULO", compra!.Loja);
    }

    [Fact]
    public void Aceita_valor_com_separador_de_milhar_e_hora_de_um_digito()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Sua compra no cartão final 0007 no valor de R$ 1.234,56, dia 02/01/2027 às 9:05, em LOJA TESTE     RIO     BRA, foi aprovada.");

        Assert.Equal(1234.56m, compra!.Valor);
        Assert.Equal(new TimeOnly(9, 5), compra.Hora);
        Assert.Equal("LOJA TESTE", compra.Loja);
    }

    [Theory]
    [InlineData("Seu código de verificação é 123456. Não compartilhe.")]
    [InlineData("Seu saldo disponível é R$ 1.000,00.")]
    [InlineData("Sua compra no cartão final 1234 no valor de R$ 0,00, dia 15/12/2026 às 13:24, em LOJA   SP   BRA, foi aprovada.")]
    [InlineData("Sua compra no cartão final 1234 no valor de R$ 9,99, dia 32/13/2026 às 13:24, em LOJA   SP   BRA, foi aprovada.")]
    [InlineData("")]
    [InlineData(null)]
    public void Texto_que_nao_e_compra_conhecida_nao_e_lido(string? texto) =>
        Assert.Null(LeitorDeNotificacaoBancaria.Ler(texto));

    [Fact]
    public void Le_compra_do_c6_com_loja_de_duas_colunas()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Compra aprovada no cartão final 2861, de R$ 8,47, em PAES E DOCES SAO PEDRO    Sao Paulo    BRA, em 19/12/2026, às 10:32.");

        Assert.NotNull(compra);
        Assert.Equal("PAES E DOCES SAO PEDRO", compra.Loja);
        Assert.Equal(8.47m, compra.Valor);
        Assert.Equal(new DateOnly(2026, 12, 19), compra.Data);
        Assert.Equal(new TimeOnly(10, 32), compra.Hora);
        Assert.Equal("2861", compra.FinalDoCartao);
    }

    [Fact]
    public void Le_compra_do_c6_com_loja_de_duas_colunas_e_valor_mais_alto()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Compra aprovada no cartão final 2861, de R$ 40,80, em MINI MERC MONTE ALVERN SAO PAULO    BRA, em 19/12/2026, às 10:23.");

        Assert.NotNull(compra);
        Assert.Equal("MINI MERC MONTE ALVERN SAO PAULO", compra.Loja);
        Assert.Equal(40.80m, compra.Valor);
        Assert.Equal(new DateOnly(2026, 12, 19), compra.Data);
        Assert.Equal(new TimeOnly(10, 23), compra.Hora);
        Assert.Equal("2861", compra.FinalDoCartao);
    }

    [Fact]
    public void Le_compra_do_c6_com_loja_de_nome_curto()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Compra aprovada no cartão final 2861, de R$ 74,30, em 99                SAO PAULO    BRA, em 18/12/2026, às 23:57.");

        Assert.NotNull(compra);
        Assert.Equal("99", compra.Loja);
        Assert.Equal(74.30m, compra.Valor);
        Assert.Equal(new DateOnly(2026, 12, 18), compra.Data);
        Assert.Equal(new TimeOnly(23, 57), compra.Hora);
        Assert.Equal("2861", compra.FinalDoCartao);
    }

    [Theory]
    [InlineData("Seu código de verificação é 123456. Não compartilhe.")]
    [InlineData("Seu saldo disponível é R$ 1.000,00.")]
    [InlineData("Aproveite: parcelamos sua fatura em até 12x!")]
    public void Texto_que_nao_e_compra_do_c6_tambem_nao_e_lido(string texto) =>
        Assert.Null(LeitorDeNotificacaoBancaria.Ler(texto));

    [Fact]
    public void Reconhece_banco_novo_com_redacao_diferente_sem_regex_especifico()
    {
        // Banco fictício, formato que não é nem Nubank nem C6: prova que a extração é genérica.
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Aviso: compra aprovada de R$ 25,00 em FARMACIA TESTE, cartão final 9999, 20/12/2026 10:00.");

        Assert.NotNull(compra);
        Assert.Equal("FARMACIA TESTE", compra.Loja);
        Assert.Equal(25.00m, compra.Valor);
        Assert.Equal(new DateOnly(2026, 12, 20), compra.Data);
        Assert.Equal(new TimeOnly(10, 0), compra.Hora);
        Assert.Equal("9999", compra.FinalDoCartao);
    }

    private const string FraseSemFinalNemAno =
        "Sua compra foi aprovada\nOlá! Compra aprovada de R$ 19,90 em LOJA EXEMPLO BAIRRO no dia 21/12 às 12:31 no seu cartão Exemplo. Boas compras.";

    [Fact]
    public void Le_compra_do_itau_sem_final_do_cartao_e_sem_ano()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(FraseSemFinalNemAno, new DateOnly(2026, 12, 21));

        Assert.Equal(new CompraLida("LOJA EXEMPLO BAIRRO", 19.90m, new DateOnly(2026, 12, 21), new TimeOnly(12, 31), "", "Exemplo"), compra);
    }

    [Theory]
    [InlineData("31/12", "2027-01-01", "2026-12-31")]
    [InlineData("22/12", "2026-12-21", "2026-12-22")]
    public void Data_sem_ano_usa_o_ano_mais_provavel(string diaEMes, string hoje, string esperada)
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(FraseSemFinalNemAno.Replace("21/12", diaEMes), DateOnly.Parse(hoje));

        Assert.Equal(DateOnly.Parse(esperada), compra?.Data);
    }

    [Theory]
    [InlineData("Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO, não foi aprovada.")]
    [InlineData("Compra não aprovada no cartão final 1234, de R$ 9,99, em LOJA EXEMPLO, em 15/12/2026, às 13:24.")]
    [InlineData("COMPRA NAO APROVADA no cartão final 1234, de R$ 9,99, em LOJA EXEMPLO, em 15/12/2026, às 13:24.")]
    [InlineData("Compra não autorizada no cartão final 1234, de R$ 9,99, em LOJA EXEMPLO, em 15/12/2026, às 13:24.")]
    public void Compra_recusada_nao_e_lida(string texto) =>
        Assert.Null(LeitorDeNotificacaoBancaria.Ler(texto));

    [Fact]
    public void Nao_em_outra_frase_nao_descarta_compra_aprovada()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Compra aprovada no cartão final 1234, de R$ 9,99, em LOJA EXEMPLO    SAO PAULO    BRA, em 15/12/2026, às 13:24. Caso não reconheça, ligue para o banco.");

        Assert.Equal("LOJA EXEMPLO", compra?.Loja);
    }

    [Fact]
    public void Texto_maior_que_o_limite_nao_e_lido()
    {
        var textoGrande = new string('a', 2001);

        Assert.Null(LeitorDeNotificacaoBancaria.Ler(textoGrande));
    }

    [Fact]
    public void Valor_acima_do_limite_nao_e_lido()
    {
        var compra = LeitorDeNotificacaoBancaria.Ler(
            "Compra aprovada no cartão final 2861, de R$ 1.500.000,00, em LOJA TESTE    SAO PAULO    BRA, em 19/12/2026, às 10:32.");

        Assert.Null(compra);
    }
}

/// <summary>Avisos de compra e chave do atalho. Dados fictícios.</summary>
public class CapturaServiceTests
{
    private const string Frase =
        "Sua compra no cartão final 1234 no valor de R$ 9,99, dia 15/12/2026 às 13:24, em LOJA EXEMPLO     SAO PAULO     BRA, foi aprovada.";

    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private CapturaService Capturas() => new(_amb.NovoContexto(), PushSemConfiguracao());
    private ChaveDeCapturaService Chaves() => new(_amb.NovoContexto());

    // Sem Push:ChavePublica/Push:ChavePrivada configuradas: o envio vira no-op (não deve quebrar a captura).
    private PushService PushSemConfiguracao() =>
        new(_amb.NovoContexto(), new PushConfig(null, null), NullLogger<PushService>.Instance);

    private async Task<string> NovaChaveAsync() => (await Chaves().GerarAsync(_amb.UsuarioId, _ct)).Chave;

    [Fact]
    public async Task Compra_reconhecida_vira_aviso_pendente()
    {
        var chave = await NovaChaveAsync();

        var resultado = await Capturas().ReceberAsync(chave, Frase, null, _ct);

        Assert.Equal(EstadoDaCaptura.Registrada, resultado.Estado);
        var aviso = Assert.Single(await Capturas().ListarAsync(_amb.UsuarioId, _ct));
        Assert.Equal(("LOJA EXEMPLO", 9.99m, "13:24", "1234", StatusCompraDetectada.Pendente),
            (aviso.Loja, aviso.Valor, aviso.Hora, aviso.FinalDoCartao, aviso.Status));
        Assert.Equal(new DateOnly(2026, 12, 15), aviso.Data);
    }

    [Fact]
    public void Notificacao_traz_o_valor_no_titulo_e_a_data_no_corpo()
    {
        var mensagem = CapturaService.MensagemDoAviso(
            new CompraLida("LOJA EXEMPLO", 1234.5m, new DateOnly(2026, 12, 5), new TimeOnly(9, 7), ""));

        Assert.Equal(("✅ R$ 1.234,50 em Loja Exemplo", "05/12 às 09:07 · toque para incluir"), mensagem);
    }

    [Fact]
    public async Task Aviso_repetido_nao_e_gravado_duas_vezes()
    {
        var chave = await NovaChaveAsync();

        await Capturas().ReceberAsync(chave, Frase, null, _ct);
        var segundo = await Capturas().ReceberAsync(chave, Frase, null, _ct);

        Assert.Equal(EstadoDaCaptura.Duplicada, segundo.Estado);
        Assert.Single(await Capturas().ListarAsync(_amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Texto_desconhecido_e_ignorado_e_nada_e_guardado()
    {
        var chave = await NovaChaveAsync();

        var resultado = await Capturas().ReceberAsync(chave, "Seu código de verificação é 123456.", null, _ct);

        Assert.Equal(EstadoDaCaptura.Ignorada, resultado.Estado);
        Assert.Empty(await Capturas().ListarAsync(_amb.UsuarioId, _ct));
        Assert.Equal(0, await _amb.NovoContexto().ComprasDetectadas.CountAsync(_ct));
    }

    [Fact]
    public async Task Compra_sem_final_do_cartao_vira_aviso_com_final_vazio()
    {
        var chave = await NovaChaveAsync();

        var resultado = await Capturas().ReceberAsync(chave,
            "Compra aprovada de R$ 19,90 em LOJA EXEMPLO no dia 15/12 às 13:24 no seu cartão Exemplo.", null, _ct);

        Assert.Equal(EstadoDaCaptura.Registrada, resultado.Estado);
        var aviso = Assert.Single(await Capturas().ListarAsync(_amb.UsuarioId, _ct));
        Assert.Equal(("", "Exemplo"), (aviso.FinalDoCartao, aviso.NomeDoCartao));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("pgc_chave-que-nao-existe")]
    public async Task Chave_invalida_e_recusada(string? chave)
    {
        await NovaChaveAsync();

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => Capturas().ReceberAsync(chave, Frase, null, _ct));
        Assert.Empty(await Capturas().ListarAsync(_amb.UsuarioId, _ct));
    }

    [Fact]
    public async Task Gerar_nova_chave_revoga_a_anterior()
    {
        var antiga = await NovaChaveAsync();
        var nova = await NovaChaveAsync();

        await Assert.ThrowsAsync<NaoAutorizadoException>(() => Capturas().ReceberAsync(antiga, Frase, null, _ct));
        Assert.Equal(EstadoDaCaptura.Registrada, (await Capturas().ReceberAsync(nova, Frase, null, _ct)).Estado);
    }

    [Fact]
    public async Task Revogar_faz_o_atalho_parar_de_funcionar()
    {
        var chave = await NovaChaveAsync();

        await Chaves().RevogarAsync(_amb.UsuarioId, _ct);

        Assert.False((await Chaves().ObterAsync(_amb.UsuarioId, _ct)).Ativa);
        await Assert.ThrowsAsync<NaoAutorizadoException>(() => Capturas().ReceberAsync(chave, Frase, null, _ct));
    }

    [Fact]
    public async Task Texto_da_chave_nao_fica_guardado_e_o_uso_e_registrado()
    {
        var gerada = await Chaves().GerarAsync(_amb.UsuarioId, _ct);
        Assert.StartsWith(gerada.Status.Prefixo!, gerada.Chave);

        var salva = await _amb.NovoContexto().ChavesDeCaptura.SingleAsync(_ct);
        Assert.NotEqual(gerada.Chave, salva.HashDaChave);
        Assert.DoesNotContain(gerada.Chave, salva.HashDaChave + salva.Prefixo);
        Assert.Null(salva.UltimoUsoEm);

        await Capturas().ReceberAsync(gerada.Chave, Frase, null, _ct);

        Assert.NotNull((await Chaves().ObterAsync(_amb.UsuarioId, _ct)).UltimoUsoEm);
    }

    [Fact]
    public async Task Aviso_chega_so_para_o_dono_da_chave()
    {
        var chave = await NovaChaveAsync();
        await Capturas().ReceberAsync(chave, Frase, null, _ct);

        var outroUsuario = Guid.NewGuid();
        var aviso = Assert.Single(await Capturas().ListarAsync(_amb.UsuarioId, _ct));

        Assert.Empty(await Capturas().ListarAsync(outroUsuario, _ct));
        await Assert.ThrowsAsync<NaoEncontradoException>(() =>
            Capturas().DefinirStatusAsync(outroUsuario, aviso.Id, StatusCompraDetectada.Incluida, _ct));
    }

    [Fact]
    public async Task Incluir_descartar_e_desfazer_mudam_so_o_status()
    {
        var chave = await NovaChaveAsync();
        await Capturas().ReceberAsync(chave, Frase, null, _ct);
        var id = Assert.Single(await Capturas().ListarAsync(_amb.UsuarioId, _ct)).Id;

        Assert.Equal(StatusCompraDetectada.Incluida, (await Capturas().DefinirStatusAsync(_amb.UsuarioId, id, StatusCompraDetectada.Incluida, _ct)).Status);
        Assert.Equal(StatusCompraDetectada.Descartada, (await Capturas().DefinirStatusAsync(_amb.UsuarioId, id, StatusCompraDetectada.Descartada, _ct)).Status);
        Assert.Equal(StatusCompraDetectada.Pendente, (await Capturas().DefinirStatusAsync(_amb.UsuarioId, id, StatusCompraDetectada.Pendente, _ct)).Status);
        // Nenhum lançamento é criado por este serviço
        Assert.Equal(0, await _amb.NovoContexto().Lancamentos.CountAsync(_ct));
    }

    [Fact]
    public async Task Compra_tratada_ha_mais_de_uma_semana_sai_da_lista_mas_a_pendente_fica()
    {
        var velha = new CompraDetectada(_amb.UsuarioId, "VELHA", 5m, new DateOnly(2026, 11, 1), new TimeOnly(8, 0), "1234");
        velha.Descartar();
        typeof(EntityBase).GetProperty(nameof(EntityBase.CriadoEm))!.SetValue(velha, DateTime.UtcNow.AddDays(-10));
        var pendente = new CompraDetectada(_amb.UsuarioId, "PENDENTE", 6m, new DateOnly(2026, 11, 2), new TimeOnly(9, 0), "1234");
        typeof(EntityBase).GetProperty(nameof(EntityBase.CriadoEm))!.SetValue(pendente, DateTime.UtcNow.AddDays(-10));
        await using (var db = _amb.NovoContexto())
        {
            db.ComprasDetectadas.AddRange(velha, pendente);
            await db.SaveChangesAsync(_ct);
        }

        var lista = await Capturas().ListarAsync(_amb.UsuarioId, _ct);

        Assert.Equal("PENDENTE", Assert.Single(lista).Loja);
    }
}

public class CapturaHttpTests
{
    [Fact]
    public async Task Sem_chave_a_captura_responde_401_e_o_painel_exige_login()
    {
        using var factory = new ApiFactory();
        var client = factory.CreateClient();

        var semChave = await client.PostAsJsonAsync("/api/capturas", new { texto = "qualquer coisa" });
        var painel = await client.GetAsync("/api/compras-detectadas");
        var chave = await client.PostAsync("/api/chave-de-captura", null);

        Assert.Equal(HttpStatusCode.Unauthorized, semChave.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, painel.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, chave.StatusCode);
    }
}
