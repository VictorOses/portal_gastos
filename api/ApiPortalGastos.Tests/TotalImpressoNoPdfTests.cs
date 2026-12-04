using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Tests;

/// <summary>Total lido do próprio PDF (Nubank e C6). Dados fictícios.</summary>
public class TotalImpressoNoPdfTests
{
    private static TextoDePdf Texto(params string[] linhas) => new(linhas, linhas);

    [Theory]
    [InlineData("Nu Pagamentos S.A.", "Esta é a sua fatura no valor de R$ 1.030,00", "Nubank")]
    [InlineData("No app do C6 Bank", "Valor da fatura: R$ 1.030,00 Anuidade: Isento", "C6")]
    public void Dispensa_o_total_digitado_quando_a_soma_bate_com_o_impresso(string marca, string rotulo, string banco)
    {
        var texto = Texto(marca, rotulo, "Limite total: R$ 9.000,00", "03/11 LOJA MODELO 1.000,00", "04/11 PADARIA TESTE 30,00");

        var fatura = LeitorDeFatura.LerPdf(texto, "2026-12", null);

        Assert.Equal(banco, fatura.Banco);
        Assert.False(fatura.LeituraGenerica);
        Assert.Equal(2, fatura.Linhas.Count);
    }

    [Fact]
    public void Pede_o_total_quando_a_soma_nao_bate_com_o_impresso()
    {
        var texto = Texto("No app do C6 Bank", "Valor da fatura: R$ 99,00", "03/11 LOJA MODELO 10,00");

        var erro = Assert.Throws<RegraDeNegocioException>(() => LeitorDeFatura.LerPdf(texto, "2026-12", null));

        Assert.Contains("99,00", erro.Message);
    }

    [Fact]
    public void Total_digitado_vale_mais_que_o_impresso_e_marca_para_conferir()
    {
        var texto = Texto("No app do C6 Bank", "Valor da fatura: R$ 99,00", "03/11 LOJA MODELO 10,00");

        var fatura = LeitorDeFatura.LerPdf(texto, "2026-12", 99m);

        Assert.Equal("C6", fatura.Banco);
        Assert.True(fatura.LeituraGenerica);
    }

    [Fact]
    public void Banco_desconhecido_continua_exigindo_o_total()
    {
        var texto = Texto("Banco Exemplo", "Valor da fatura: R$ 10,00", "03/11 LOJA MODELO 10,00");

        Assert.Throws<RegraDeNegocioException>(() => LeitorDeFatura.LerPdf(texto, "2026-12", null));
    }
}
