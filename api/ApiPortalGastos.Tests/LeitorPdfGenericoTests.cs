using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

/// <summary>Dados inteiramente fictícios.</summary>
public class LeitorPdfGenericoTests
{
    private static LinhaFatura Uma(string linha, string competencia = "2026-12") =>
        Assert.Single(LeitorPdfGenerico.Ler([linha], competencia));

    [Theory]
    [InlineData("03/11 LOJA EXEMPLO 10,00")]
    [InlineData("03/11/2026 LOJA EXEMPLO R$ 10,00")]
    [InlineData("03/11/26 LOJA EXEMPLO 10,00")]
    [InlineData("03 NOV LOJA EXEMPLO R$ 10,00")]
    [InlineData("3 de nov. de 2026 LOJA EXEMPLO R$ 10,00")]
    [InlineData("@ 03/11 LOJA EXEMPLO 10,00 0,00")]
    public void Aceita_os_formatos_comuns_de_data_e_valor(string texto)
    {
        var linha = Uma(texto);

        Assert.Equal((new DateOnly(2026, 11, 3), "LOJA EXEMPLO", 10m, TipoLinhaFatura.Compra),
            (linha.Data, linha.Descricao, linha.Valor, linha.Tipo));
    }

    [Theory]
    [InlineData("03 NOV •••• 1234 LOJA EXEMPLO R$ 10,00")]
    [InlineData("03/11 **** 1234 LOJA EXEMPLO 10,00")]
    public void Remove_o_final_do_cartao_da_descricao(string texto) => Assert.Equal("LOJA EXEMPLO", Uma(texto).Descricao);

    [Fact]
    public void Compra_internacional_fica_so_com_o_nome_da_loja()
    {
        var linha = Uma("23 nov LOJA EXTERIOR USD 18,42 | Cotação USD: R$6,20 114,16");

        Assert.Equal(("LOJA EXTERIOR", 114.16m), (linha.Descricao, linha.Valor));
    }

    [Theory]
    [InlineData("03/11 LOJA EXEMPLO 3/10 1.250,00")]
    [InlineData("03/11 LOJA EXEMPLO - Parcela 3/10 R$ 1.250,00")]
    [InlineData("03/11 LOJA EXEMPLO (3 de 10) 1.250,00")]
    public void Reconhece_parcela(string texto)
    {
        var linha = Uma(texto);

        Assert.Equal(("LOJA EXEMPLO", 1250m, 3, 10), (linha.Descricao, linha.Valor, linha.ParcelaAtual, linha.TotalParcelas));
    }

    [Theory]
    [InlineData("09/11 PAGAMENTO DE FATURA -500,00", TipoLinhaFatura.Pagamento)]
    [InlineData("09/11 Pagamento recebido R$ 500,00", TipoLinhaFatura.Pagamento)]
    [InlineData("09 nov Inclusao de Pagamento 500,00", TipoLinhaFatura.Pagamento)]
    [InlineData("09 nov Inclusão de Pagamento 500,00", TipoLinhaFatura.Pagamento)]
    [InlineData("09/11 LOJA EXEMPLO - R$ 500,00", TipoLinhaFatura.Estorno)]
    [InlineData("09/11 LOJA EXEMPLO 500,00 CR", TipoLinhaFatura.Estorno)]
    [InlineData("09/11 PGT*CONTA DE LUZ 500,00", TipoLinhaFatura.Compra)]
    public void Classifica_pagamento_estorno_e_compra(string texto, TipoLinhaFatura tipo) => Assert.Equal(tipo, Uma(texto).Tipo);

    [Theory]
    [InlineData("Vencimento 10/12/2026")]
    [InlineData("04/11/26 a 03/12/26")]
    [InlineData("03/11 SALDO ANTERIOR 900,00")]
    [InlineData("31/02 LOJA EXEMPLO 10,00")]
    [InlineData("03/11 JUROS DE 15,79% a.m.")]
    public void Ignora_o_que_nao_e_compra(string texto) => Assert.Empty(LeitorPdfGenerico.Ler([texto], "2026-12"));

    [Fact]
    public void Exige_o_total_e_escolhe_a_leitura_que_bate_com_ele()
    {
        var texto = new TextoDePdf(
            Inteiras: ["01/11 LOJA A 10,00 02/11 LOJA B 20,00"],
            PorColuna: ["01/11 LOJA A 10,00", "02/11 LOJA B 20,00"]);

        Assert.Throws<RegraDeNegocioException>(() => LeitorDeFatura.LerPdf(texto, "2026-12", null));
        var fatura = LeitorDeFatura.LerPdf(texto, "2026-12", 30m);

        Assert.True(fatura.LeituraGenerica);
        Assert.Equal(2, fatura.Linhas.Count);
    }

    [Fact]
    public void Pdf_sem_compras_gera_mensagem_clara()
    {
        var erro = Assert.Throws<RegraDeNegocioException>(() => LeitorDeFatura.LerPdf(new TextoDePdf([], []), "2026-12", 10m));

        Assert.Contains("imagem", erro.Message);
    }
}
