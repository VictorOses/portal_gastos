using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Domain.Excecoes;
using ApiPortalGastos.Infra.Data.Arquivos;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Fonts.Standard14Fonts;
using UglyToad.PdfPig.Writer;

namespace ApiPortalGastos.Tests;

/// <summary>Dados inteiramente fictícios, no formato do PDF do Santander.</summary>
public class LeitorPdfSantanderTests
{
    private static readonly string[] Esquerda =
    [
        "Banco Santander", "Detalhamento da Fatura", "Pagamento e Demais Créditos",
        "09/11 PAGAMENTO DE FATURA-INTERNET -500,00", "Despesas", "03/12 ANUIDADE DIFERENCIADA 02/12 0,00",
        "Parcelamentos", "3 19/09 LOJA FICTICIA 03/10 100,00", "Despesas", "@ 03/11 EMV METR 5,40",
    ];

    private static readonly string[] Direita =
    [
        "10/11 MERCADO EXEMPLO 1.200,00", "13/11 ACADEMIA TESTE 80,00", "13/11 ACADEMIA TESTE -80,00",
        "VALOR TOTAL 1.385,40 0,00", "Resumo da Fatura", "Saldo Anterior 500,00",
        "(+) Total Despesas/Débitos no Brasil 1.385,40", "(+) Total Despesas/Débitos no Exterior 0,00",
        "(-) Total de pagamentos 500,00", "(-) Total de créditos 80,00",
    ];

    private static string[] Todas => [.. Esquerda, .. Direita];

    [Fact]
    public void Le_compras_parcelas_estorno_e_pagamento_ignorando_icones_e_anuidade_zerada()
    {
        var linhas = LeitorPdfSantander.Ler(Todas, "2026-12");

        Assert.Equal(4, linhas.Count(l => l.Tipo == TipoLinhaFatura.Compra));
        Assert.Equal(500m, Assert.Single(linhas, l => l.Tipo == TipoLinhaFatura.Pagamento).Valor);
        Assert.Equal(80m, Assert.Single(linhas, l => l.Tipo == TipoLinhaFatura.Estorno).Valor);
        var parcela = Assert.Single(linhas, l => l.TotalParcelas.HasValue);
        Assert.Equal(("LOJA FICTICIA", 3, 10, new DateOnly(2026, 9, 19)), (parcela.Descricao, parcela.ParcelaAtual, parcela.TotalParcelas, parcela.Data));
        Assert.Contains(linhas, l => l.Descricao == "EMV METR" && l.Valor == 5.40m);
    }

    [Fact]
    public void Compra_de_mes_posterior_ao_pagamento_e_do_ano_anterior()
    {
        var linhas = LeitorPdfSantander.Ler(Todas, "2027-01");

        Assert.All(linhas, l => Assert.Equal(2026, l.Data.Year));
    }

    [Fact]
    public void Recusa_quando_a_soma_nao_bate_com_o_resumo()
    {
        var semUmaCompra = Todas.Where(l => !l.Contains("MERCADO")).ToArray();

        var erro = Assert.Throws<RegraDeNegocioException>(() => LeitorPdfSantander.Ler(semUmaCompra, "2026-12"));

        Assert.Contains("não bateu", erro.Message);
    }

    [Fact]
    public void Extrai_um_pdf_de_duas_colunas_lendo_a_esquerda_antes_da_direita()
    {
        // Sem acentos: a fonte padrão do gerador de teste não os codifica
        string[] esquerda = ["Detalhamento da Fatura", "3 19/09 LOJA FICTICIA 03/10 100,00", "@ 03/11 EMV METR 5,40"];
        string[] direita = ["10/11 MERCADO EXEMPLO 1.200,00", "13/11 ACADEMIA TESTE -80,00"];
        var builder = new PdfDocumentBuilder();
        var fonte = builder.AddStandard14Font(Standard14Font.Helvetica);
        var pagina = builder.AddPage(595, 842);
        // A direita é escrita primeiro, para garantir que a ordem vem da posição
        for (var i = 0; i < direita.Length; i++) pagina.AddText(direita[i], 7, new PdfPoint(320, 800 - i * 14), fonte);
        for (var i = 0; i < esquerda.Length; i++) pagina.AddText(esquerda[i], 7, new PdfPoint(20, 800 - i * 14), fonte);

        var texto = new ExtratorDePdfPig().Extrair(builder.Build());

        Assert.Equal([.. esquerda, .. direita], texto.PorColuna);
        Assert.StartsWith("Detalhamento da Fatura 10/11", texto.Inteiras[0]);
    }

    [Fact]
    public void Arquivo_que_nao_e_pdf_gera_mensagem_clara()
    {
        Assert.Throws<RegraDeNegocioException>(() => new ExtratorDePdfPig().Extrair([1, 2, 3]));
    }
}
