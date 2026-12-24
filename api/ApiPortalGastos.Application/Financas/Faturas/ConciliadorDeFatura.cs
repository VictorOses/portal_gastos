using System.Globalization;
using System.Text.RegularExpressions;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Financas.Faturas;

public enum SituacaoConciliacao
{
    Encontrada = 1,
    /// <summary>Há um candidato, mas o usuário precisa confirmar.</summary>
    Possivel = 2,
    Pendente = 3,
    /// <summary>Faz parte de um agrupamento cujo total não bate com o da fatura.</summary>
    Parcial = 4,
}

/// <summary>Lançamento (ou item de um agrupado) do app que corresponde a uma compra da fatura.</summary>
public sealed record ReferenciaApp(Guid LancamentoId, Guid? ItemId, string Descricao, decimal Valor, DateOnly Data, bool MesAnterior);

public sealed record LinhaConciliada(LinhaFatura Linha, SituacaoConciliacao Situacao, ReferenciaApp? Correspondente = null, string? Motivo = null);

/// <summary>Anotado no cartão neste mês, mas ausente da fatura.</summary>
public sealed record SoNoApp(ReferenciaApp Lancamento, bool PossivelDuplicidade);

public enum TipoGrupo
{
    /// <summary>Várias compras somam exatamente um lançamento (ou grupo) do app.</summary>
    Consolidado = 1,
    /// <summary>O lançamento (ou grupo) existe, mas o total não bate.</summary>
    Parcial = 2,
}

/// <summary>Várias compras da fatura relacionadas a um único lançamento (ou grupo) do app.</summary>
/// <param name="Linhas">Números das linhas da fatura.</param>
public sealed record GrupoConciliado(
    Guid LancamentoId, string Descricao, TipoGrupo Tipo, decimal TotalNoApp, decimal TotalNaFatura, IReadOnlyList<int> Linhas)
{
    /// <summary>Fatura − app: positivo = falta anotar.</summary>
    public decimal Diferenca => TotalNaFatura - TotalNoApp;
}

public sealed record ResultadoConciliacao(
    IReadOnlyList<LinhaConciliada> Linhas, IReadOnlyList<SoNoApp> SoNoApp, IReadOnlyList<GrupoConciliado> Grupos);

/// <summary>
/// Confere as compras de uma fatura com os lançamentos do app. O valor decide quem é candidato; a descrição, o grau
/// de confiança; a data só desempata. Só no fim uma compra sem par é comparada com outro valor da mesma loja. Cada lançamento (ou item) corresponde a uma única compra. Não grava nada.
/// </summary>
public static partial class ConciliadorDeFatura
{
    /// <summary>No mês anterior só vale o que foi anotado na época da compra: evita casar a assinatura do mês passado com a deste.</summary>
    public const int DiasDeToleranciaNoMesAnterior = 3;

    /// <summary>Até quanto (em relação à fatura) o valor anotado pode variar e ainda parecer a mesma compra: gorjeta, frete, erro de digitação.</summary>
    public const decimal VariacaoMaximaDoValor = 0.25m;

    /// <summary>Com valor diferente, só vale o que foi anotado perto da data: duas compras na mesma loja são comuns.</summary>
    public const int DiasDeToleranciaComOutroValor = 7;

    /// <summary>Descrição do item que a tela de conciliação cria quando só sabe a diferença de um grupo.</summary>
    private const string DescricaoDoComplemento = "Complemento da fatura";

    /// <param name="DataDaCompra">Quando a compra aconteceu; nulo = não dá para saber (complemento de um grupo).</param>
    private sealed record Unidade(ReferenciaApp Ref, Guid? CartaoId, int? Parcela, int? Total, string Texto, DateOnly? DataDaCompra);

    // "(28/11)" no fim da descrição: data original de uma compra incluída no dia 01 de outro mês
    [GeneratedRegex(@"\((?<dia>\d{2})/(?<mes>\d{2})\)\s*$")]
    private static partial Regex DataOriginal();

    public static ResultadoConciliacao Conciliar(
        IReadOnlyList<LinhaFatura> compras,
        Guid cartaoId,
        IReadOnlyList<LancamentoResolvido> doMes,
        IReadOnlyList<LancamentoResolvido> doMesAnterior,
        IReadOnlySet<int>? vinculadas = null)
    {
        var unidades = Unidades(doMes, mesAnterior: false).Concat(Unidades(doMesAnterior, mesAnterior: true)).ToList();
        var doCartao = unidades.Where(u => u.CartaoId == cartaoId).ToList();
        var usadas = new HashSet<Unidade>(ReferenceEqualityComparer.Instance);
        var resultado = new LinhaConciliada?[compras.Count];
        var grupos = new List<GrupoConciliado>();
        // De um grupo com itens em vários cartões, só a parte deste cartão é comparada com a fatura
        var lancamentos = doMes.Select(l => l.ParteNoCartao(cartaoId)).OfType<LancamentoResolvido>().ToDictionary(l => l.Id);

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

        // 4. Agrupamentos: grupos conferidos item a item e totais que não batem
        CasarGruposComItens();
        // Vinculada pelo usuário e sozinha na loja: um valor próximo é a própria compra, não um total em que ela entra
        CasarValorDiferente(l => vinculadas?.Contains(l.Numero) == true && compras.Count(c => Loja(c) == Loja(l)) == 1);
        CasarAgrupamentosPeloTotal();

        // 5. Divergências que o usuário precisa olhar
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

        // 6. Mesma loja, perto da data, com outro valor: sem isso a compra seria incluída de novo
        CasarValorDiferente(_ => true);

        var linhas = compras.Select((l, i) => resultado[i] ?? new LinhaConciliada(l, SituacaoConciliacao.Pendente)).ToList();

        var soNoApp = doCartao
            .Where(u => !u.Ref.MesAnterior && !usadas.Contains(u))
            .Select(u => new SoNoApp(u.Ref, doCartao.Any(outra => usadas.Contains(outra) && !outra.Ref.MesAnterior
                && outra.Ref.Valor == u.Ref.Valor && SemelhancaDeDescricao.Parecidas(outra.Texto, u.Texto))))
            .ToList();

        return new ResultadoConciliacao(linhas, soNoApp, grupos);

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
                    Math.Abs(compras[i].Data.DayNumber - (u.DataDaCompra ?? u.Ref.Data).DayNumber),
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

        void CasarValorDiferente(Func<LinhaFatura, bool> vale)
        {
            // O que está num grupo com total diferente já é resolvido completando o grupo
            var candidatas = doCartao
                .Where(u => !u.Ref.MesAnterior && !u.Total.HasValue && grupos.All(g => g.LancamentoId != u.Ref.LancamentoId))
                .ToList();
            Casar(candidatas,
                (l, u) => !l.TotalParcelas.HasValue && vale(l) && ValorProximo(l, u)
                          && SemelhancaDeDescricao.Nota(l.Descricao, u.Texto) > 0.5,
                (_, _) => (SituacaoConciliacao.Possivel, "Valor diferente."));
        }

        void CasarSomas()
        {
            var porLoja = Enumerable.Range(0, compras.Count)
                .Where(i => resultado[i] is null && !compras[i].TotalParcelas.HasValue)
                .GroupBy(i => Loja(compras[i]))
                .Where(g => g.Key.Length > 0 && g.Count() > 1)
                .ToList();

            foreach (var grupo in porLoja)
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
                grupos.Add(new GrupoConciliado(unidade.Ref.LancamentoId, unidade.Ref.Descricao, TipoGrupo.Consolidado,
                    unidade.Ref.Valor, soma, indices.Select(i => compras[i].Numero).ToList()));
            }
        }

        // Compras que sobraram, da mesma loja de outra já reconhecida num grupo com itens, pertencem a ele
        void CasarGruposComItens()
        {
            var reconhecidos = Enumerable.Range(0, compras.Count)
                .Where(i => resultado[i]?.Correspondente is { ItemId: not null, MesAnterior: false } r && lancamentos.ContainsKey(r.LancamentoId))
                .GroupBy(i => resultado[i]!.Correspondente!.LancamentoId)
                .ToList();

            foreach (var reconhecido in reconhecidos)
            {
                var lancamento = lancamentos[reconhecido.Key];

                var lojas = reconhecido.Where(i => resultado[i]!.Situacao == SituacaoConciliacao.Encontrada).Select(i => Loja(compras[i])).Where(l => l.Length > 0).ToHashSet();
                var sobras = SemCandidato().Where(i => lojas.Contains(Loja(compras[i]))).ToList();
                var indices = reconhecido.Concat(sobras).Order().ToList();
                if (indices.Count < 2) continue;

                RegistrarGrupo(lancamento, indices, sobras);
            }
        }

        // Lançamento (ou grupo) com a mesma descrição de um conjunto de compras, mesmo que o total não bata
        void CasarAgrupamentosPeloTotal()
        {
            var porLoja = SemCandidato()
                .GroupBy(i => Loja(compras[i]))
                // Com vínculo salvo, uma compra sozinha já basta para apontar o total em que ela entra
                .Where(g => g.Key.Length > 0 && (g.Count() > 1 || vinculadas?.Contains(compras[g.First()].Numero) == true))
                .ToList();

            foreach (var loja in porLoja)
            {
                var indices = loja.ToList();
                var soma = indices.Sum(i => compras[i].Valor);
                var candidato = doCartao
                    .Where(u => !u.Ref.MesAnterior && !u.Total.HasValue && lancamentos.ContainsKey(u.Ref.LancamentoId))
                    .GroupBy(u => u.Ref.LancamentoId)
                    .Where(unidadesDoLancamento => unidadesDoLancamento.All(u => !usadas.Contains(u)))
                    .Select(g => lancamentos[g.Key])
                    .Where(l => SemelhancaDeDescricao.Parecidas(loja.Key, TextoCompleto(l)))
                    .OrderByDescending(l => SemelhancaDeDescricao.Nota(loja.Key, TextoCompleto(l)))
                    .ThenBy(l => Math.Abs(l.Valor - soma))
                    .FirstOrDefault();
                if (candidato is null) continue;

                RegistrarGrupo(candidato, indices, indices);
                foreach (var u in doCartao.Where(u => u.Ref.LancamentoId == candidato.Id)) usadas.Add(u);
            }
        }

        void RegistrarGrupo(LancamentoResolvido lancamento, List<int> indices, List<int> semItem)
        {
            var naFatura = indices.Sum(i => compras[i].Valor);
            var tipo = naFatura == lancamento.Valor ? TipoGrupo.Consolidado : TipoGrupo.Parcial;
            var referencia = new ReferenciaApp(lancamento.Id, null, lancamento.Descricao, lancamento.Valor, lancamento.Data, false);

            foreach (var i in semItem)
            {
                resultado[i] = tipo == TipoGrupo.Consolidado
                    ? new LinhaConciliada(compras[i], SituacaoConciliacao.Encontrada, referencia, "A soma confere com o grupo.")
                    : new LinhaConciliada(compras[i], SituacaoConciliacao.Parcial, referencia, "O total do grupo não bate.");
            }
            // Total conferido: os itens que sobraram do grupo já estão representados nas compras
            if (tipo == TipoGrupo.Consolidado)
            {
                foreach (var u in doCartao.Where(u => !u.Ref.MesAnterior && u.Ref.LancamentoId == lancamento.Id)) usadas.Add(u);
            }
            // O grupo inteiro substitui uma soma já registrada para um item dele
            grupos.RemoveAll(g => g.LancamentoId == lancamento.Id);
            grupos.Add(new GrupoConciliado(lancamento.Id, lancamento.Descricao, tipo, lancamento.Valor, naFatura,
                indices.Select(i => compras[i].Numero).ToList()));
        }

        IEnumerable<int> SemCandidato() =>
            Enumerable.Range(0, compras.Count).Where(i => resultado[i] is null && !compras[i].TotalParcelas.HasValue);
    }

    private static string Loja(LinhaFatura linha) => string.Join(' ', SemelhancaDeDescricao.Palavras(linha.Descricao));

    private static string TextoCompleto(LancamentoResolvido l) => string.Join(' ', l.Itens.Select(i => i.Descricao).Prepend(l.Descricao));

    private static bool ValorProximo(LinhaFatura linha, Unidade unidade) =>
        Math.Abs(linha.Valor - unidade.Ref.Valor) <= linha.Valor * VariacaoMaximaDoValor
        && unidade.DataDaCompra is { } data && Math.Abs(linha.Data.DayNumber - data.DayNumber) <= DiasDeToleranciaComOutroValor;

    private static bool DentroDoPeriodo(LinhaFatura linha, Unidade unidade) =>
        !unidade.Ref.MesAnterior
        || (unidade.DataDaCompra is { } data && Math.Abs(linha.Data.DayNumber - data.DayNumber) <= DiasDeToleranciaNoMesAnterior);

    /// <summary>
    /// Compra de outro mês incluída pela conciliação fica no dia 01 com a data original na descrição. É essa data que
    /// vale na comparação: senão a fatura seguinte reaproveitaria a compra, por estar perto do dia 01.
    /// </summary>
    private static DateOnly? DataDaCompra(string descricao, DateOnly anotada)
    {
        if (anotada.Day != 1) return anotada;
        if (descricao == DescricaoDoComplemento) return null;
        if (DataOriginal().Match(descricao) is not { Success: true } m) return anotada;

        var dia = int.Parse(m.Groups["dia"].Value, CultureInfo.InvariantCulture);
        var mes = int.Parse(m.Groups["mes"].Value, CultureInfo.InvariantCulture);
        if (mes is < 1 or > 12) return anotada;
        var ano = mes > anotada.Month ? anotada.Year - 1 : anotada.Year;
        return dia >= 1 && dia <= DateTime.DaysInMonth(ano, mes) ? new DateOnly(ano, mes, dia) : anotada;
    }

    /// <summary>Um agrupado é conferido item a item; o total do grupo não é uma compra.</summary>
    private static IEnumerable<Unidade> Unidades(IEnumerable<LancamentoResolvido> lancamentos, bool mesAnterior)
    {
        foreach (var l in lancamentos.Where(l => l.Categoria != CategoriaLancamento.Receita))
        {
            if (l.Itens.Count == 0)
            {
                yield return new Unidade(new ReferenciaApp(l.Id, null, l.Descricao, l.Valor, l.Data, mesAnterior),
                    l.CartaoId, l.ParcelaAtual, l.TotalParcelas, l.Descricao, DataDaCompra(l.Descricao, l.Data));
                continue;
            }
            foreach (var item in l.Itens)
            {
                yield return new Unidade(new ReferenciaApp(l.Id, item.Id, item.Descricao, item.Valor, item.Data, mesAnterior),
                    item.CartaoId ?? l.CartaoId, null, null, $"{item.Descricao} {l.Descricao}", DataDaCompra(item.Descricao, item.Data));
            }
        }
    }
}
