using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;

namespace ApiPortalGastos.Application.Financas;

/// <summary>
/// Leva a inclusão, a correção ou a exclusão de um lançamento que continua (parcela em aberto ou recorrente)
/// aos meses seguintes que já estão salvos. Os não salvos não precisam: são derivados do anterior.
/// A cópia é reconhecida pelo ID derivado; se o usuário a editou ou apagou à mão, ela não é tocada
/// e a propagação para ali.
/// </summary>
public static class PropagadorDeLancamentos
{
    /// <summary>Bancos arredondam as parcelas: alguns centavos de diferença ainda são a mesma compra.</summary>
    private const decimal DiferencaEntreParcelas = 0.05m;

    /// <param name="antes">Como o lançamento estava (nulo = acabou de ser incluído).</param>
    /// <param name="depois">Como ele ficou (nulo = foi excluído).</param>
    /// <param name="mesesSalvos">Todos os meses salvos do usuário, já com a alteração no mês de origem.</param>
    public static void Propagar(
        string competencia, LancamentoResolvido? antes, LancamentoResolvido? depois, IReadOnlyCollection<MesFinanceiro> mesesSalvos)
    {
        var salvos = mesesSalvos.ToDictionary(m => m.Competencia, StringComparer.Ordinal);
        var ultimoSalvo = salvos.Keys.Max(StringComparer.Ordinal);
        // Resolve um mês por vez, sempre depois de ele já ter recebido a alteração
        var resolvedor = new ResolvedorDeMeses(mesesSalvos);

        while (string.CompareOrdinal(competencia, ultimoSalvo) < 0)
        {
            var anterior = competencia;
            competencia = Competencia.Deslocar(competencia, 1);
            antes = antes is null ? null : ResolvedorDeMeses.Continuar(antes, competencia);
            depois = depois is null ? null : ResolvedorDeMeses.Continuar(depois, competencia);
            if (antes is null && depois is null) return;

            if (salvos.TryGetValue(competencia, out var mes)
                && !AplicarNoMes(mes, antes, depois, () => resolvedor.Resolver(anterior).Lancamentos))
            {
                return;
            }
        }
    }

    /// <returns>false = a cópia deste mês é do usuário; os meses seguintes continuam a partir dela.</returns>
    private static bool AplicarNoMes(
        MesFinanceiro mes, LancamentoResolvido? antes, LancamentoResolvido? depois, Func<IReadOnlyList<LancamentoResolvido>> doMesAnterior)
    {
        var id = (depois ?? antes)!.Id;
        var copia = mes.Lancamentos.FirstOrDefault(l => l.Id == id);

        if (copia is null)
        {
            // Já deveria estar aqui e não está: o usuário apagou
            if (antes is not null || depois is null) return false;
            if (JaLancadoAMao(mes, depois, doMesAnterior())) return false;
            mes.AdicionarLancamento(depois.Categoria, ParaDados(depois, manterIdsDosItens: true), depois.Id);
            return true;
        }

        if (antes is null || !MesmoConteudo(LancamentoResolvido.De(copia), antes)) return false;
        if (depois is null) mes.RemoverLancamento(id);
        // Itens com IDs novos: o EF não aceita trocar um item por outro de mesmo ID
        else mes.AtualizarLancamento(id, ParaDados(depois with { Local = copia.Local }, manterIdsDosItens: false), depois.Categoria);
        return true;
    }

    /// <summary>
    /// O usuário pode já ter lançado a continuação por conta própria. Cópias de outros lançamentos do mês
    /// anterior não valem: duas compras iguais continuam sendo duas.
    /// </summary>
    private static bool JaLancadoAMao(MesFinanceiro mes, LancamentoResolvido copia, IReadOnlyList<LancamentoResolvido> doMesAnterior)
    {
        var copiasDeOutros = doMesAnterior.Select(l => ResolvedorDeMeses.IdDerivado(mes.Competencia, l.Id)).ToHashSet();
        return mes.Lancamentos.Any(l =>
            !copiasDeOutros.Contains(l.Id)
            && l.Categoria == copia.Categoria
            && string.Equals(l.Descricao, copia.Descricao, StringComparison.OrdinalIgnoreCase)
            && l.ParcelaAtual == copia.ParcelaAtual
            && l.TotalParcelas == copia.TotalParcelas
            && (copia.ParcelaAtual is null
                || (l.CartaoId == copia.CartaoId && Math.Abs(l.Valor - copia.Valor) <= DiferencaEntreParcelas)));
    }

    /// <summary>O local não conta: a cópia pode ter o dela e continua acompanhando o original.</summary>
    private static bool MesmoConteudo(LancamentoResolvido a, LancamentoResolvido b) =>
        a with { Id = b.Id, Itens = b.Itens, Local = b.Local } == b && ConteudoDosItens(a).SequenceEqual(ConteudoDosItens(b));

    private static IEnumerable<(DateOnly, string, decimal, Guid?, Guid?)> ConteudoDosItens(LancamentoResolvido l) =>
        l.Itens.Select(i => (i.Data, i.Descricao, i.Valor, i.TagId, i.CartaoId)).Order();

    private static DadosLancamento ParaDados(LancamentoResolvido l, bool manterIdsDosItens) => new(
        l.Descricao, l.Valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas,
        l.Itens.Select(i => new DadosItem(i.Descricao, i.Valor, i.Data, manterIdsDosItens ? i.Id : null, i.TagId, i.CartaoId)).ToList(),
        l.Recorrente, l.TagId, l.Local);
}
