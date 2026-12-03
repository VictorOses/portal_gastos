using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Financas.Faturas;

public enum SituacaoConciliacao
{
    Encontrada = 1,
    /// <summary>Há um candidato, mas o usuário precisa confirmar.</summary>
    Possivel = 2,
    Pendente = 3,
}

/// <summary>Lançamento (ou item de um agrupado) do app que corresponde a uma compra da fatura.</summary>
public sealed record ReferenciaApp(Guid LancamentoId, Guid? ItemId, string Descricao, decimal Valor, DateOnly Data, bool MesAnterior);

public sealed record LinhaConciliada(LinhaFatura Linha, SituacaoConciliacao Situacao, ReferenciaApp? Correspondente = null, string? Motivo = null);

/// <summary>Anotado no cartão neste mês, mas ausente da fatura.</summary>
public sealed record SoNoApp(ReferenciaApp Lancamento, bool PossivelDuplicidade);

public sealed record ResultadoConciliacao(IReadOnlyList<LinhaConciliada> Linhas, IReadOnlyList<SoNoApp> SoNoApp);

/// <summary>
/// Confere as compras de uma fatura com os lançamentos do app. O valor decide quem é candidato; a descrição, o grau
/// de confiança; a data só desempata. Cada lançamento (ou item) corresponde a uma única compra. Não grava nada.
/// </summary>
public static class ConciliadorDeFatura
{
    /// <summary>No mês anterior só vale o que foi anotado na época da compra: evita casar a assinatura do mês passado com a deste.</summary>
    public const int DiasDeToleranciaNoMesAnterior = 3;

    private sealed record Unidade(ReferenciaApp Ref, Guid? CartaoId, int? Parcela, int? Total, string Texto);

    public static ResultadoConciliacao Conciliar(
        IReadOnlyList<LinhaFatura> compras,
        Guid cartaoId,
        IReadOnlyList<LancamentoResolvido> doMes,
        IReadOnlyList<LancamentoResolvido> doMesAnterior)
    {
        var unidades = Unidades(doMes, mesAnterior: false).Concat(Unidades(doMesAnterior, mesAnterior: true)).ToList();
        var doCartao = unidades.Where(u => u.CartaoId == cartaoId).ToList();
        var usadas = new HashSet<Unidade>(ReferenceEqualityComparer.Instance);
        var resultado = new LinhaConciliada?[compras.Count];

        // 1. Parcelas: número, total e valor. A data é ignorada (o C6 informa a data da compra original)
        Casar(doCartao,
            (l, u) => l.TotalParcelas.HasValue && !u.Ref.MesAnterior && u.Parcela == l.ParcelaAtual && u.Total == l.TotalParcelas && u.Ref.Valor == l.Valor,
            (_, _) => (SituacaoConciliacao.Encontrada, null));

        // 2. Compras à vista de mesmo valor
        Casar(doCartao,
            (l, u) => !l.TotalParcelas.HasValue && !u.Total.HasValue && u.Ref.Valor == l.Valor && DentroDoPeriodo(l, u),
            (l, u) => SemelhancaDeDescricao.Parecidas(l.Descricao, u.Texto)
                ? (SituacaoConciliacao.Encontrada, u.Ref.MesAnterior ? "Anotada no mês anterior." : null)
                : (SituacaoConciliacao.Possivel, "Mesmo valor, descrição diferente."));

        // 3. Várias compras da mesma loja anotadas como um total (ex.: passagens de metrô)
        CasarSomas();

        // 4. Divergências que o usuário precisa olhar
        Casar(doCartao,
            (l, u) => l.TotalParcelas.HasValue && !u.Ref.MesAnterior && u.Total == l.TotalParcelas && u.Ref.Valor == l.Valor,
            (l, u) => (SituacaoConciliacao.Possivel, $"Parcela diferente: fatura {l.ParcelaAtual}/{l.TotalParcelas}, app {u.Parcela}/{u.Total}."));
        Casar(doCartao,
            (l, u) => l.TotalParcelas.HasValue && !u.Ref.MesAnterior && u.Parcela == l.ParcelaAtual && u.Total == l.TotalParcelas
                      && SemelhancaDeDescricao.Parecidas(l.Descricao, u.Texto),
            (_, _) => (SituacaoConciliacao.Possivel, "Valor da parcela diferente."));
        Casar(doCartao,
            (l, u) => l.TotalParcelas.HasValue && !u.Total.HasValue && u.Ref.Valor == l.Valor && DentroDoPeriodo(l, u),
            (_, _) => (SituacaoConciliacao.Possivel, "Anotada sem parcelamento."));
        Casar(unidades.Where(u => u.CartaoId != cartaoId && !u.Ref.MesAnterior).ToList(),
            (l, u) => u.Ref.Valor == l.Valor,
            (_, u) => (SituacaoConciliacao.Possivel, u.CartaoId is null ? "Anotada sem cartão." : "Anotada em outro cartão."));

        var linhas = compras.Select((l, i) => resultado[i] ?? new LinhaConciliada(l, SituacaoConciliacao.Pendente)).ToList();

        var soNoApp = doCartao
            .Where(u => !u.Ref.MesAnterior && !usadas.Contains(u))
            .Select(u => new SoNoApp(u.Ref, doCartao.Any(outra => usadas.Contains(outra) && !outra.Ref.MesAnterior
                && outra.Ref.Valor == u.Ref.Valor && SemelhancaDeDescricao.Parecidas(outra.Texto, u.Texto))))
            .ToList();

        return new ResultadoConciliacao(linhas, soNoApp);

        // Entre todos os pares possíveis, escolhe primeiro os de descrição mais parecida e depois os de data mais próxima
        void Casar(
            IReadOnlyList<Unidade> candidatas,
            Func<LinhaFatura, Unidade, bool> combina,
            Func<LinhaFatura, Unidade, (SituacaoConciliacao, string?)> classificar)
        {
            var pares =
                from i in Enumerable.Range(0, compras.Count)
                where resultado[i] is null
                from u in candidatas
                where !usadas.Contains(u) && combina(compras[i], u)
                orderby SemelhancaDeDescricao.Nota(compras[i].Descricao, u.Texto) descending,
                    u.Ref.MesAnterior,
                    Math.Abs(compras[i].Data.DayNumber - u.Ref.Data.DayNumber),
                    i
                select (Indice: i, Unidade: u);

            foreach (var (i, u) in pares.ToList())
            {
                if (resultado[i] is not null || usadas.Contains(u)) continue;
                var (situacao, motivo) = classificar(compras[i], u);
                resultado[i] = new LinhaConciliada(compras[i], situacao, u.Ref, motivo);
                usadas.Add(u);
            }
        }

        void CasarSomas()
        {
            var grupos = Enumerable.Range(0, compras.Count)
                .Where(i => resultado[i] is null && !compras[i].TotalParcelas.HasValue)
                .GroupBy(i => string.Join(' ', SemelhancaDeDescricao.Palavras(compras[i].Descricao)))
                .Where(g => g.Key.Length > 0 && g.Count() > 1)
                .ToList();

            foreach (var grupo in grupos)
            {
                var indices = grupo.ToList();
                var soma = indices.Sum(i => compras[i].Valor);
                var unidade = doCartao
                    .Where(u => !usadas.Contains(u) && !u.Ref.MesAnterior && !u.Total.HasValue && u.Ref.Valor == soma)
                    .OrderByDescending(u => SemelhancaDeDescricao.Nota(grupo.Key, u.Texto))
                    .FirstOrDefault();
                if (unidade is null) continue;

                var situacao = SemelhancaDeDescricao.Parecidas(grupo.Key, unidade.Texto) ? SituacaoConciliacao.Encontrada : SituacaoConciliacao.Possivel;
                foreach (var i in indices)
                {
                    resultado[i] = new LinhaConciliada(compras[i], situacao, unidade.Ref, $"Soma de {indices.Count} compras da mesma loja.");
                }
                usadas.Add(unidade);
            }
        }
    }

    private static bool DentroDoPeriodo(LinhaFatura linha, Unidade unidade) =>
        !unidade.Ref.MesAnterior || Math.Abs(linha.Data.DayNumber - unidade.Ref.Data.DayNumber) <= DiasDeToleranciaNoMesAnterior;

    /// <summary>Um agrupado é conferido item a item; o total do grupo não é uma compra.</summary>
    private static IEnumerable<Unidade> Unidades(IEnumerable<LancamentoResolvido> lancamentos, bool mesAnterior)
    {
        foreach (var l in lancamentos.Where(l => l.Categoria != CategoriaLancamento.Receita))
        {
            if (l.Itens.Count == 0)
            {
                yield return new Unidade(new ReferenciaApp(l.Id, null, l.Descricao, l.Valor, l.Data, mesAnterior),
                    l.CartaoId, l.ParcelaAtual, l.TotalParcelas, l.Descricao);
                continue;
            }
            foreach (var item in l.Itens)
            {
                yield return new Unidade(new ReferenciaApp(l.Id, item.Id, item.Descricao, item.Valor, item.Data, mesAnterior),
                    l.CartaoId, null, null, $"{item.Descricao} {l.Descricao}");
            }
        }
    }
}
