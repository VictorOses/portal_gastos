using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Análises sobre os gastos do usuário: tendência, categoria que mais mudou, ranking por tag,
/// maiores lançamentos do mês e projeção de fechamento. Só lê dados — nada aqui grava no banco.
/// </summary>
public class InsightsService(IAppDbContext db)
{
    /// <summary>Quantos meses anteriores entram na média de comparação.</summary>
    public const int MesesComparacaoPadrao = 3;

    /// <summary>Quantos meses (incluindo o atual) aparecem no gráfico de evolução por categoria.</summary>
    public const int MesesGrafico = 6;

    /// <summary>Categorias de gasto consideradas (compartilhado entra pela parte do usuário).</summary>
    private static readonly CategoriaLancamento[] CategoriasDeGasto =
    [
        CategoriaLancamento.GastoFixo, CategoriaLancamento.CartaoCredito, CategoriaLancamento.Pix,
        CategoriaLancamento.GastoExtra, CategoriaLancamento.Compartilhado,
    ];

    public async Task<InsightsDto> ObterAsync(Guid usuarioId, string competencia, CancellationToken ct)
    {
        Competencia.Validar(competencia);
        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .ToListAsync(ct);
        var ocultas = await db.CategoriasOcultas.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);
        var resolvedor = new ResolvedorDeMeses(meses, ocultas, await Compartilhamentos.CarregarAsync(db, usuarioId, ct));

        var atual = resolvedor.Resolver(competencia);

        // Só entram na média meses dentro do histórico real (nada antes do primeiro mês salvo, que viria vazio)
        var primeiraCompetencia = meses.Count > 0 ? meses.Min(m => m.Competencia) : null;
        var anteriores = Enumerable.Range(1, MesesComparacaoPadrao)
            .Select(i => Competencia.Deslocar(competencia, -i))
            .Where(c => primeiraCompetencia is not null && string.CompareOrdinal(c, primeiraCompetencia) >= 0)
            .Select(resolvedor.Resolver)
            .ToList();

        var tags = await db.Tags.AsNoTracking().Where(t => t.UsuarioId == usuarioId).ToDictionaryAsync(t => t.Id, t => t.Nome, ct);

        return new InsightsDto(
            anteriores.Count,
            CalcularTendencia(atual, anteriores),
            CalcularCategoriasVariacao(atual, anteriores),
            CalcularGastoPorTag(atual, tags),
            CalcularMaioresGastos(atual),
            CalcularProjecao(atual, competencia),
            CalcularEvolucaoPorCategoria(competencia, resolvedor));
    }

    private static TendenciaDto? CalcularTendencia(MesResolvido atual, IReadOnlyList<MesResolvido> anteriores)
    {
        if (anteriores.Count == 0) return null;
        var media = anteriores.Average(m => m.Gastos);
        var percentual = media > 0 ? Math.Round((atual.Gastos - media) / media * 100m, 1) : (decimal?)null;
        var direcao = percentual is null or 0 ? "estavel" : Math.Abs(percentual.Value) < 5 ? "estavel" : percentual > 0 ? "alta" : "baixa";
        return new TendenciaDto(atual.Gastos, Math.Round(media, 2), percentual, direcao);
    }

    /// <summary>Valor de uma categoria de gasto que entra no total do usuário (compartilhado só a parte dele, somando o que recebe de quem divide com ele).</summary>
    private static decimal ValorDaCategoria(MesResolvido mes, CategoriaLancamento categoria) =>
        categoria == CategoriaLancamento.Compartilhado ? mes.MinhaParteCompartilhados + (mes.Recebido?.MinhaParte ?? 0m) : mes.TotalDe(categoria);

    private static List<CategoriaVariacaoDto> CalcularCategoriasVariacao(MesResolvido atual, IReadOnlyList<MesResolvido> anteriores)
    {
        if (anteriores.Count == 0) return [];
        return CategoriasDeGasto.Select(categoria =>
        {
            var valorAtual = ValorDaCategoria(atual, categoria);
            var media = anteriores.Average(m => ValorDaCategoria(m, categoria));
            var percentual = media > 0 ? Math.Round((valorAtual - media) / media * 100m, 1) : (decimal?)null;
            return new CategoriaVariacaoDto(categoria, valorAtual, Math.Round(media, 2), percentual);
        })
        // Maior diferença em valor absoluto primeiro (mais fácil de notar do que % quando a base é pequena)
        .OrderByDescending(c => Math.Abs(c.ValorAtual - c.MediaAnterior))
        .ToList();
    }

    private static List<GastoPorTagDto> CalcularGastoPorTag(MesResolvido atual, IReadOnlyDictionary<Guid, string> tags)
    {
        // (tagId, valor) de cada item que conta como gasto do usuário — cada item de um grupo com a tag
        // própria (ou a do grupo, se não tiver); lançamento simples conta como um "item" único
        var valores = atual.Lancamentos
            .Where(l => l.EhGasto && atual.Contabiliza(l.Categoria))
            .SelectMany(l =>
            {
                // Compartilhado: só a parte do usuário entra no ranking, como no total de gastos
                var fator = l.Categoria == CategoriaLancamento.Compartilhado ? atual.PercentualCompartilhado / 100m : 1m;
                return l.Itens.Count > 0
                    ? l.Itens.Select(i => (TagId: i.TagId ?? l.TagId, Valor: Math.Round(i.Valor * fator, 2, MidpointRounding.AwayFromZero)))
                    : [(TagId: l.TagId, Valor: Math.Round(l.Valor * fator, 2, MidpointRounding.AwayFromZero))];
            })
            .ToList();
        // As tags são de quem lançou: o que vem de outra conta entra sem tag
        if (atual.Recebido is { MinhaParte: > 0 } recebido) valores.Add((TagId: null, Valor: recebido.MinhaParte));

        var total = valores.Sum(v => v.Valor);
        if (total <= 0) return [];

        return valores
            .GroupBy(v => v.TagId)
            .Select(g =>
            {
                var valor = g.Sum(v => v.Valor);
                return new GastoPorTagDto(
                    g.Key,
                    g.Key.HasValue ? tags.GetValueOrDefault(g.Key.Value, "Tag removida") : "Sem tag",
                    valor,
                    Math.Round(valor / total * 100m, 1));
            })
            .OrderByDescending(g => g.Valor)
            .ToList();
    }

    private static List<MaiorGastoDto> CalcularMaioresGastos(MesResolvido atual, int quantidade = 5) =>
        atual.Lancamentos
            .Where(l => l.EhGasto && atual.Contabiliza(l.Categoria))
            .Concat(atual.Recebido?.Lancamentos ?? [])
            .OrderByDescending(l => l.Valor)
            .Take(quantidade)
            .Select(l => new MaiorGastoDto(l.Descricao, l.Categoria, l.Valor, l.Data))
            .ToList();

    private static ProjecaoMesDto? CalcularProjecao(MesResolvido atual, string competencia)
    {
        var hoje = DateOnly.FromDateTime(DateTime.Today);
        if (Competencia.De(hoje) != competencia) return null; // só faz sentido para o mês corrente de verdade

        var diasNoMes = Competencia.UltimoDia(competencia).Day;
        var diasPassados = Math.Min(hoje.Day, diasNoMes);
        if (diasPassados <= 0) return null;

        decimal MeuValor(LancamentoResolvido l) => l.Categoria == CategoriaLancamento.Compartilhado
            ? Math.Round(l.Valor * atual.PercentualCompartilhado / 100m, 2, MidpointRounding.AwayFromZero)
            : l.Valor;

        var gastosAteAgora = atual.Lancamentos
            .Where(l => l.EhGasto && atual.Contabiliza(l.Categoria) && l.Data <= hoje)
            .Sum(MeuValor)
            + (atual.Recebido is { } recebido ? recebido.Lancamentos.Where(l => l.Data <= hoje).Sum(l => recebido.ParteDe(l.Valor)) : 0m);

        var gastosPorDia = gastosAteAgora / diasPassados;
        var gastosProjetados = Math.Round(gastosPorDia * diasNoMes, 2);
        var saldoProjetado = atual.Totais.Receita - gastosProjetados;

        return new ProjecaoMesDto(diasPassados, diasNoMes, gastosAteAgora, gastosProjetados, saldoProjetado);
    }

    private static List<MesCategoriaDto> CalcularEvolucaoPorCategoria(string competencia, ResolvedorDeMeses resolvedor) =>
        Enumerable.Range(0, MesesGrafico)
            .Select(i => resolvedor.Resolver(Competencia.Deslocar(competencia, i - MesesGrafico + 1)))
            .Select(m => new MesCategoriaDto(
                m.Competencia,
                m.TotalDe(CategoriaLancamento.GastoFixo),
                m.TotalDe(CategoriaLancamento.CartaoCredito),
                m.TotalDe(CategoriaLancamento.Pix),
                m.TotalDe(CategoriaLancamento.GastoExtra),
                ValorDaCategoria(m, CategoriaLancamento.Compartilhado)))
            .ToList();
}
