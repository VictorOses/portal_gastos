using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

/// <summary>Leitura dos CSVs. Todos os dados são fictícios: nunca colar faturas reais no repositório.</summary>
public class LeitoresDeFaturaTests
{
    private const string CabecalhoC6 =
        "Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)";

    private static string C6(params string[] linhas) => string.Join("\r\n", [CabecalhoC6, .. linhas, ""]);

    [Fact]
    public void Nubank_le_compra_pagamento_e_parcela()
    {
        var linhas = LeitorCsvNubank.Ler(
            "date,title,amount\n2026-11-28,Emv Metrô*100,\"5,40\"\n2026-11-09,Pagamento recebido,\"- 1.234,56\"\n2026-11-01,Loja Exemplo - Parcela 6/6,326.67\n");

        Assert.Equal(new LinhaFatura(2, new DateOnly(2026, 11, 28), "Emv Metrô*100", 5.40m, TipoLinhaFatura.Compra), linhas[0]);
        Assert.Equal((TipoLinhaFatura.Pagamento, 1234.56m), (linhas[1].Tipo, linhas[1].Valor));
        Assert.Equal(new LinhaFatura(4, new DateOnly(2026, 11, 1), "Loja Exemplo", 326.67m, TipoLinhaFatura.Compra, 6, 6), linhas[2]);
    }

    [Fact]
    public void C6_le_parcela_pagamento_e_estorno()
    {
        var linhas = LeitorCsvC6.Ler(C6(
            "19/07/2026;PESSOA TESTE;0;Departamento;LOJA*EXEMPLO;4/6;0;0;45.14",
            "06/10/2026;PESSOA TESTE;0;-;\"Inclusao de Pagamento    \";Única;0;0;-1000.00",
            "28/10/2026;PESSOA TESTE;0;-;Estorno Tarifa;Única;0;0;-50.00"));

        Assert.Equal(new LinhaFatura(2, new DateOnly(2026, 7, 19), "LOJA*EXEMPLO", 45.14m, TipoLinhaFatura.Compra, 4, 6), linhas[0]);
        Assert.Equal((TipoLinhaFatura.Pagamento, "Inclusao de Pagamento"), (linhas[1].Tipo, linhas[1].Descricao));
        Assert.Equal((TipoLinhaFatura.Estorno, 50.00m), (linhas[2].Tipo, linhas[2].Valor));
    }

    [Fact]
    public void Layout_desconhecido_e_recusado()
    {
        var ex = Assert.Throws<RegraDeNegocioException>(() => LeitorCsvNubank.Ler("data;descricao;valor\n"));
        Assert.Contains("Nubank", ex.Message);
        Assert.Throws<RegraDeNegocioException>(() => LeitorCsvC6.Ler("date,title,amount\n"));
    }

    [Theory]
    [InlineData("2026-11-01,Loja,abc")]
    [InlineData("2026-11-01,Loja,1.801")]
    [InlineData("31/02/2026,Loja,1.00")]
    [InlineData("2026-11-01,Loja")]
    public void Linha_invalida_informa_o_numero(string linha)
    {
        var ex = Assert.Throws<RegraDeNegocioException>(() => LeitorCsvNubank.Ler("date,title,amount\n" + linha));
        Assert.StartsWith("Linha 2", ex.Message);
    }
}

public class AnalisadorDeFaturaTests
{
    private static LinhaFatura Compra(string descricao, decimal valor) => new(1, new DateOnly(2026, 10, 23), descricao, valor, TipoLinhaFatura.Compra);
    private static LinhaFatura Estorno(string descricao, decimal valor) => new(2, new DateOnly(2026, 10, 24), descricao, valor, TipoLinhaFatura.Estorno);

    [Fact]
    public void Estorno_da_mesma_loja_com_diferenca_de_centavos_anula_a_compra()
    {
        var analise = AnalisadorDeFatura.Analisar([Compra("SERVICO* ONLINE SUB  SA", 1000.58m), Estorno("SERVICO* ONLINE SUB", 1000.00m)]);

        Assert.Empty(analise.Compras);
        var estorno = Assert.Single(analise.Estornos);
        Assert.Equal((TipoEstorno.Anulacao, 0.58m), (estorno.Tipo, estorno.Sobra));
        Assert.Equal(0.58m, analise.TotalLiquido);
    }

    [Fact]
    public void Estorno_com_nome_diferente_so_e_sugerido()
    {
        var analise = AnalisadorDeFatura.Analisar([Compra("Anuidade Diferenciada", 50m), Estorno("Estorno Tarifa", 50m)]);

        Assert.Single(analise.Compras);
        Assert.Equal(TipoEstorno.AnulacaoSugerida, Assert.Single(analise.Estornos).Tipo);
    }

    [Fact]
    public void Estorno_parcial_e_estorno_sem_compra()
    {
        var analise = AnalisadorDeFatura.Analisar([Compra("Loja Exemplo", 100m), Estorno("Estorno Loja Exemplo", 30m), Estorno("Outra Coisa", 7m)]);

        Assert.Equal((TipoEstorno.Parcial, 70m), (analise.Estornos[0].Tipo, analise.Estornos[0].Sobra));
        Assert.Equal(TipoEstorno.SemCompra, analise.Estornos[1].Tipo);
    }

    [Fact]
    public void Um_estorno_anula_so_uma_de_duas_compras_identicas()
    {
        var analise = AnalisadorDeFatura.Analisar([Compra("Loja", 20m), Compra("Loja", 20m), Estorno("Estorno Loja", 20m)]);

        Assert.Single(analise.Compras);
    }

    [Fact]
    public void Pagamento_nao_entra_nas_compras_nem_no_total()
    {
        var pagamento = new LinhaFatura(3, new DateOnly(2026, 10, 6), "Pagamento recebido", 900m, TipoLinhaFatura.Pagamento);

        var analise = AnalisadorDeFatura.Analisar([Compra("Loja", 10m), pagamento]);

        Assert.Single(analise.Compras);
        Assert.Single(analise.Pagamentos);
        Assert.Equal(10m, analise.TotalLiquido);
    }
}

public class ConciliadorDeFaturaTests
{
    private static readonly Guid Cartao = Guid.NewGuid();

    private static LinhaFatura Linha(string descricao, decimal valor, int dia = 10, int? parcela = null, int? total = null) =>
        new(1, new DateOnly(2026, 11, dia), descricao, valor, TipoLinhaFatura.Compra, parcela, total);

    private static LancamentoResolvido App(string descricao, decimal valor, DateOnly? data = null,
        int? parcela = null, int? total = null, CategoriaLancamento categoria = CategoriaLancamento.CartaoCredito, bool semCartao = false) =>
        new(Guid.NewGuid(), categoria, descricao, valor, data ?? new DateOnly(2026, 11, 10), semCartao ? null : Cartao, parcela, total, []);

    private static ResultadoConciliacao Conciliar(LinhaFatura[] linhas, LancamentoResolvido[] mes, LancamentoResolvido[]? anterior = null) =>
        ConciliadorDeFatura.Conciliar(linhas, Cartao, mes, anterior ?? []);

    [Theory]
    [InlineData("EMV METRO (28/10)")] // incluída da fatura anterior: a data real é outubro
    [InlineData("Complemento da fatura")]
    public void Compra_incluida_no_dia_01_nao_e_reaproveitada_pela_fatura_seguinte(string descricao)
    {
        // Anotada em 01/11 (mês anterior), a 3 dias de uma passagem nova de 04/11
        var anterior = App(descricao, 5.40m, new DateOnly(2026, 11, 1));

        var r = Conciliar([Linha("EMV METRO", 5.40m, dia: 4)], [], [anterior]);

        Assert.Equal(SituacaoConciliacao.Pendente, r.Linhas[0].Situacao);
    }

    [Fact]
    public void Compra_feita_mesmo_no_dia_01_continua_valendo_no_mes_anterior()
    {
        var r = Conciliar([Linha("EMV METRO", 5.40m, dia: 2)], [], [App("EMV METRO", 5.40m, new DateOnly(2026, 11, 1))]);

        Assert.Equal(SituacaoConciliacao.Encontrada, r.Linhas[0].Situacao);
    }

    [Fact]
    public void Data_original_na_descricao_vale_na_comparacao_com_o_mes_anterior()
    {
        var anterior = App("EMV METRO (30/10)", 5.40m, new DateOnly(2026, 11, 1));

        var r = Conciliar([Linha("EMV METRO", 5.40m) with { Data = new DateOnly(2026, 10, 30) }], [], [anterior]);

        Assert.Equal(SituacaoConciliacao.Encontrada, r.Linhas[0].Situacao);
    }

    [Fact]
    public void Mesmo_valor_e_descricao_parecida_e_encontrada()
    {
        var r = Conciliar([Linha("PAG*PadariaCentral", 12m)], [App("Padaria", 12m)]);

        Assert.Equal(SituacaoConciliacao.Encontrada, r.Linhas[0].Situacao);
        Assert.Empty(r.SoNoApp);
    }

    [Fact]
    public void Mesmo_valor_com_descricao_diferente_e_possivel()
    {
        var r = Conciliar([Linha("PAG*JoaoDaSilva", 12m)], [App("Pão da manhã", 12m)]);

        Assert.Equal(SituacaoConciliacao.Possivel, r.Linhas[0].Situacao);
    }

    [Fact]
    public void Sem_valor_igual_fica_pendente_e_o_lancamento_aparece_so_no_app()
    {
        var r = Conciliar([Linha("Mercado", 80m)], [App("Mercado", 40m)]);

        Assert.Equal(SituacaoConciliacao.Pendente, r.Linhas[0].Situacao);
        Assert.False(Assert.Single(r.SoNoApp).PossivelDuplicidade);
    }

    [Fact]
    public void Mesma_loja_perto_da_data_com_valor_proximo_e_valor_diferente()
    {
        var app = App("Leroy Merlin", 142m, new DateOnly(2026, 11, 12));

        var r = Conciliar([Linha("LEROY MERLIN SP", 152m)], [app]);

        var linha = Assert.Single(r.Linhas);
        Assert.Equal((SituacaoConciliacao.Possivel, "Valor diferente."), (linha.Situacao, linha.Motivo));
        Assert.Equal((app.Id, 142m), (linha.Correspondente!.LancamentoId, linha.Correspondente.Valor));
        Assert.Empty(r.SoNoApp);
    }

    [Theory]
    [InlineData("Leroy Merlin", 100, 10)] // valor longe demais
    [InlineData("Leroy Merlin", 142, 20)] // data longe demais
    [InlineData("Posto Merlin", 142, 10)] // só metade do nome
    public void Compra_distante_em_valor_data_ou_nome_continua_pendente(string descricao, int valor, int dia)
    {
        var r = Conciliar([Linha("Leroy Merlin", 152m)], [App(descricao, valor, new DateOnly(2026, 11, dia))]);

        Assert.Equal(SituacaoConciliacao.Pendente, r.Linhas[0].Situacao);
        Assert.Single(r.SoNoApp);
    }

    [Fact]
    public void Valor_igual_tem_preferencia_sobre_valor_diferente()
    {
        var certo = App("iFood", 50m, new DateOnly(2026, 11, 16));

        var r = Conciliar([Linha("iFood", 50m)], [App("iFood", 48m), certo]);

        Assert.Equal((SituacaoConciliacao.Encontrada, certo.Id), (r.Linhas[0].Situacao, r.Linhas[0].Correspondente!.LancamentoId));
    }

    [Fact]
    public void Valor_diferente_aponta_o_item_do_grupo()
    {
        var item = new ItemResolvido(Guid.NewGuid(), "Leroy Merlin", 142m, new DateOnly(2026, 11, 10));
        var r = Conciliar([Linha("Leroy Merlin", 152m)], [App("Reforma", 142m) with { Itens = [item] }]);

        Assert.Equal(("Valor diferente.", item.Id), (r.Linhas[0].Motivo, r.Linhas[0].Correspondente!.ItemId));
    }

    [Fact]
    public void Vinculada_com_valor_proximo_e_valor_diferente_e_nao_grupo_incompleto()
    {
        var r = ConciliadorDeFatura.Conciliar([Linha("Reforma", 152m)], Cartao, [App("Reforma", 142m)], [], new HashSet<int> { 1 });

        Assert.Empty(r.Grupos);
        Assert.Equal("Valor diferente.", r.Linhas[0].Motivo);
    }

    [Fact]
    public void Cada_lancamento_vale_para_uma_compra_so()
    {
        var r = Conciliar([Linha("Emv Metrô*1", 5.40m), Linha("Emv Metrô*2", 5.40m)], [App("Metro", 5.40m)]);

        Assert.Single(r.Linhas, l => l.Situacao == SituacaoConciliacao.Encontrada);
        Assert.Single(r.Linhas, l => l.Situacao == SituacaoConciliacao.Pendente);
    }

    [Fact]
    public void Lancamento_repetido_no_app_e_alertado_como_duplicidade()
    {
        var r = Conciliar([Linha("Farmacia", 30m)], [App("Farmácia", 30m), App("Farmácia", 30m)]);

        Assert.True(Assert.Single(r.SoNoApp).PossivelDuplicidade);
    }

    [Fact]
    public void Varias_compras_anotadas_como_um_total_sao_encontradas()
    {
        var r = Conciliar([Linha("Emv Metrô*1", 5.40m), Linha("Emv Metrô*2", 5.40m)], [App("Metrô", 10.80m)]);

        Assert.All(r.Linhas, l => Assert.Equal(SituacaoConciliacao.Encontrada, l.Situacao));
        Assert.Empty(r.SoNoApp);
    }

    [Fact]
    public void Agrupado_e_conferido_item_a_item()
    {
        var data = new DateOnly(2026, 11, 10);
        var grupo = App("Metrô", 10.80m) with
        {
            Itens = [new ItemResolvido(Guid.NewGuid(), "ida", 5.40m, data), new ItemResolvido(Guid.NewGuid(), "volta", 5.40m, data)],
        };

        var r = Conciliar([Linha("Emv Metrô*1", 5.40m), Linha("Emv Metrô*2", 5.40m)], [grupo]);

        Assert.All(r.Linhas, l => Assert.Equal(SituacaoConciliacao.Encontrada, l.Situacao));
        Assert.Equal(2, r.Linhas.Select(l => l.Correspondente!.ItemId).Distinct().Count());
    }

    [Fact]
    public void Parcela_confere_numero_e_valor_ignorando_a_data()
    {
        var r = Conciliar([new LinhaFatura(1, new DateOnly(2026, 1, 9), "LOJA*EXEMPLO", 45m, TipoLinhaFatura.Compra, 4, 6)],
            [App("Loja exemplo", 45m, parcela: 4, total: 6)]);

        Assert.Equal(SituacaoConciliacao.Encontrada, r.Linhas[0].Situacao);
    }

    [Theory]
    [InlineData(45, 3, "Parcela diferente")]
    [InlineData(46, 4, "Valor da parcela diferente")]
    public void Parcela_divergente_pede_confirmacao(int valorNoApp, int parcelaNoApp, string motivo)
    {
        var r = Conciliar([Linha("Loja Exemplo", 45m, parcela: 4, total: 6)], [App("Loja exemplo", valorNoApp, parcela: parcelaNoApp, total: 6)]);

        Assert.Equal(SituacaoConciliacao.Possivel, r.Linhas[0].Situacao);
        Assert.StartsWith(motivo, r.Linhas[0].Motivo);
    }

    [Fact]
    public void Compra_anotada_no_mes_anterior_perto_da_data_e_encontrada()
    {
        var r = Conciliar([new LinhaFatura(1, new DateOnly(2026, 10, 28), "Mercado Bom", 90m, TipoLinhaFatura.Compra)],
            [], [App("Mercado", 90m, new DateOnly(2026, 10, 29))]);

        Assert.Equal(SituacaoConciliacao.Encontrada, r.Linhas[0].Situacao);
        Assert.True(r.Linhas[0].Correspondente!.MesAnterior);
    }

    [Fact]
    public void Assinatura_do_mes_anterior_nao_cobre_a_deste_mes()
    {
        var r = Conciliar([Linha("StreamingBR", 19.90m, dia: 8)], [], [App("Streaming", 19.90m, new DateOnly(2026, 10, 8))]);

        Assert.Equal(SituacaoConciliacao.Pendente, r.Linhas[0].Situacao);
        Assert.Empty(r.SoNoApp); // o que está no mês anterior não é esperado nesta fatura
    }

    [Fact]
    public void Compra_anotada_sem_cartao_e_sugerida()
    {
        var r = Conciliar([Linha("Posto", 60m)], [App("Gasolina", 60m, categoria: CategoriaLancamento.Pix, semCartao: true)]);

        Assert.Equal((SituacaoConciliacao.Possivel, "Anotada sem cartão."), (r.Linhas[0].Situacao, r.Linhas[0].Motivo));
    }

    [Fact]
    public void Compartilhado_e_comparado_pelo_valor_cheio()
    {
        var r = Conciliar([Linha("Supermercado", 300m)], [App("Supermercado", 300m, categoria: CategoriaLancamento.Compartilhado)]);

        Assert.Equal(SituacaoConciliacao.Encontrada, r.Linhas[0].Situacao);
    }

    private static LinhaFatura[] Metro(int quantidade) =>
        Enumerable.Range(1, quantidade).Select(i => Linha($"Emv Metrô*{i}", 5.40m, dia: i) with { Numero = i + 1 }).ToArray();

    private static LancamentoResolvido Grupo(string descricao, params (string Item, decimal Valor)[] itens) =>
        App(descricao, itens.Sum(i => i.Valor)) with
        {
            Itens = itens.Select(i => new ItemResolvido(Guid.NewGuid(), i.Item, i.Valor, new DateOnly(2026, 11, 10))).ToList(),
        };

    [Fact]
    public void Soma_das_compras_igual_ao_lancamento_vira_grupo_consolidado()
    {
        var r = Conciliar(Metro(5), [App("Metrô", 27m)]);

        var grupo = Assert.Single(r.Grupos);
        Assert.Equal((TipoGrupo.Consolidado, 0m, 5), (grupo.Tipo, grupo.Diferenca, grupo.Linhas.Count));
    }

    [Fact]
    public void Lancamento_com_total_menor_vira_grupo_parcial_com_a_diferenca()
    {
        var r = Conciliar(Metro(5), [App("Metrô", 21.60m)]);

        var grupo = Assert.Single(r.Grupos);
        Assert.Equal((TipoGrupo.Parcial, 21.60m, 27m, 5.40m), (grupo.Tipo, grupo.TotalNoApp, grupo.TotalNaFatura, grupo.Diferenca));
        Assert.All(r.Linhas, l => Assert.Equal(SituacaoConciliacao.Parcial, l.Situacao));
        Assert.Empty(r.SoNoApp);
    }

    [Fact]
    public void Grupo_com_itens_incompleto_aponta_a_compra_que_falta_mesmo_com_outro_nome()
    {
        var grupo = Grupo("Transporte público", ("metro", 5.40m), ("metro", 5.40m));

        var r = Conciliar(Metro(3), [grupo]);

        Assert.Equal(2, r.Linhas.Count(l => l.Situacao == SituacaoConciliacao.Encontrada));
        Assert.Single(r.Linhas, l => l.Situacao == SituacaoConciliacao.Parcial);
        Assert.Equal((TipoGrupo.Parcial, 5.40m), (r.Grupos[0].Tipo, r.Grupos[0].Diferenca));
    }

    [Fact]
    public void Grupo_com_itens_resumidos_e_total_igual_e_consolidado()
    {
        var r = Conciliar(Metro(4), [Grupo("Metrô", ("primeira semana", 10.80m), ("resto", 10.80m))]);

        Assert.All(r.Linhas, l => Assert.Equal(SituacaoConciliacao.Encontrada, l.Situacao));
        Assert.Empty(r.SoNoApp);
    }

    [Fact]
    public void Soma_em_um_item_de_grupo_nao_duplica_o_grupo()
    {
        var r = Conciliar(Metro(4), [Grupo("Metrô", ("metro ida", 10.80m), ("metro volta", 10.80m))]);

        var grupo = Assert.Single(r.Grupos);
        Assert.Equal((TipoGrupo.Consolidado, 4), (grupo.Tipo, grupo.Linhas.Count));
    }

    [Fact]
    public void Nome_sem_relacao_e_total_diferente_nao_forma_grupo()
    {
        var r = Conciliar(Metro(5), [App("Academia", 21.60m)]);

        Assert.Empty(r.Grupos);
        Assert.All(r.Linhas, l => Assert.Equal(SituacaoConciliacao.Pendente, l.Situacao));
    }
}
