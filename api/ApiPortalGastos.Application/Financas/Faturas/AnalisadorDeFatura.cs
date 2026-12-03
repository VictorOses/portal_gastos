namespace ApiPortalGastos.Application.Financas.Faturas;

public enum TipoEstorno
{
    /// <summary>Mesma loja e mesmo valor (ou diferença de centavos): a compra é anulada.</summary>
    Anulacao = 1,
    /// <summary>Valor igual ou quase, mas nomes diferentes: o usuário precisa confirmar.</summary>
    AnulacaoSugerida = 2,
    /// <summary>Mesma loja, valor menor: sugerir reduzir a compra.</summary>
    Parcial = 3,
    /// <summary>Nenhuma compra correspondente nesta fatura (ex.: compra de uma fatura anterior).</summary>
    SemCompra = 4,
}

/// <param name="Sobra">Quanto da compra continua valendo depois do estorno (negativo se o estorno for maior; 0 sem compra).</param>
public sealed record EstornoAnalisado(LinhaFatura Estorno, TipoEstorno Tipo, LinhaFatura? Compra, decimal Sobra);

/// <param name="Compras">Compras a conferir (as anuladas por estorno ficam de fora).</param>
public sealed record AnaliseFatura(
    IReadOnlyList<LinhaFatura> Compras,
    IReadOnlyList<EstornoAnalisado> Estornos,
    IReadOnlyList<LinhaFatura> Pagamentos,
    decimal TotalCompras,
    decimal TotalEstornos)
{
    /// <summary>Compras menos estornos, sem os pagamentos: é o que deve bater com o total da fatura.</summary>
    public decimal TotalLiquido => TotalCompras - TotalEstornos;
}

/// <summary>Separa os pagamentos e relaciona cada estorno com a compra que ele anula.</summary>
public static class AnalisadorDeFatura
{
    /// <summary>Diferença tolerada num estorno (variação de câmbio e de IOF).</summary>
    public const decimal ToleranciaDoEstorno = 1.00m;

    public static AnaliseFatura Analisar(IReadOnlyList<LinhaFatura> linhas)
    {
        var compras = linhas.Where(l => l.Tipo == TipoLinhaFatura.Compra).ToList();
        var estornos = linhas.Where(l => l.Tipo == TipoLinhaFatura.Estorno).ToList();
        // Por referência: duas linhas idênticas da fatura são compras diferentes
        var usadas = new HashSet<LinhaFatura>(ReferenceEqualityComparer.Instance);
        var pareados = new Dictionary<LinhaFatura, EstornoAnalisado>(ReferenceEqualityComparer.Instance);

        // Cada passada é mais permissiva que a anterior, então as certezas são resolvidas primeiro
        Parear(TipoEstorno.Anulacao, (e, c) => ValorProximo(e, c) && SemelhancaDeDescricao.Parecidas(e.Descricao, c.Descricao));
        Parear(TipoEstorno.AnulacaoSugerida, ValorProximo);
        Parear(TipoEstorno.Parcial, (e, c) => e.Valor < c.Valor && SemelhancaDeDescricao.Parecidas(e.Descricao, c.Descricao));

        var anuladas = new HashSet<LinhaFatura>(
            pareados.Values.Where(p => p.Tipo == TipoEstorno.Anulacao).Select(p => p.Compra!),
            ReferenceEqualityComparer.Instance);

        return new AnaliseFatura(
            compras.Where(c => !anuladas.Contains(c)).ToList(),
            estornos.Select(e => pareados.GetValueOrDefault(e) ?? new EstornoAnalisado(e, TipoEstorno.SemCompra, null, 0)).ToList(),
            linhas.Where(l => l.Tipo == TipoLinhaFatura.Pagamento).ToList(),
            compras.Sum(c => c.Valor),
            estornos.Sum(e => e.Valor));

        static bool ValorProximo(LinhaFatura estorno, LinhaFatura compra) => Math.Abs(compra.Valor - estorno.Valor) <= ToleranciaDoEstorno;

        void Parear(TipoEstorno tipo, Func<LinhaFatura, LinhaFatura, bool> combina)
        {
            foreach (var estorno in estornos.Where(e => !pareados.ContainsKey(e)))
            {
                var compra = compras
                    .Where(c => !usadas.Contains(c) && combina(estorno, c))
                    .OrderBy(c => Math.Abs(c.Valor - estorno.Valor))
                    .ThenBy(c => Math.Abs(c.Data.DayNumber - estorno.Data.DayNumber))
                    .FirstOrDefault();
                if (compra is null) continue;

                usadas.Add(compra);
                pareados[estorno] = new EstornoAnalisado(estorno, tipo, compra, compra.Valor - estorno.Valor);
            }
        }
    }
}
