using System.Globalization;
using System.Text;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Busca de gastos em vários meses ("quanto gastei com médico este ano?"). Só lê dados.
/// Usa a mesma resolução de meses do resto do app: meses derivados (parcelas e recorrentes copiados) entram,
/// categorias escondidas e entradas ficam de fora, e nos compartilhados conta só a parte do usuário.
/// </summary>
public class BuscaService(IAppDbContext db)
{
    public const int TermoMinimo = 2;
    public const int TermoMaximo = 60;

    public async Task<BuscaResultadoDto> BuscarAsync(Guid usuarioId, string? termo, string de, string ate, CancellationToken ct)
    {
        var texto = (termo ?? string.Empty).Trim();
        if (texto.Length is < TermoMinimo or > TermoMaximo)
        {
            throw new RegraDeNegocioException($"Digite de {TermoMinimo} a {TermoMaximo} caracteres para buscar.");
        }
        var competencias = Periodo(de, ate);

        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .ToListAsync(ct);
        var ocultas = await db.CategoriasOcultas.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);
        // Tags removidas (inativas) continuam com nome: lançamentos antigos ainda as usam
        var tags = await db.Tags.AsNoTracking().Where(t => t.UsuarioId == usuarioId)
            .ToDictionaryAsync(t => t.Id, t => Normalizar(t.Nome), ct);
        var resolvedor = new ResolvedorDeMeses(meses, ocultas);

        var procurado = Normalizar(texto);
        bool TagBate(Guid? tagId) => tagId.HasValue && tags.TryGetValue(tagId.Value, out var nome) && nome == procurado;
        bool TextoBate(string descricao) => Normalizar(descricao).Contains(procurado, StringComparison.Ordinal);

        var encontrados = new List<BuscaLancamentoDto>();
        var porMes = new List<BuscaMesDto>();
        foreach (var competencia in competencias)
        {
            var mes = resolvedor.Resolver(competencia);
            var fator = mes.PercentualCompartilhado / 100m;
            var totalDoMes = 0m;

            foreach (var l in mes.Lancamentos.Where(l => l.EhGasto && mes.Contabiliza(l.Categoria)))
            {
                decimal valor;
                IReadOnlyList<string> itens = [];
                if (TextoBate(l.Descricao) || TagBate(l.TagId))
                {
                    valor = l.Valor;
                }
                else
                {
                    // Num grupo, um item sem tag própria herda a do grupo (que aqui já sabemos que não bate)
                    var batem = l.Itens.Where(i => TextoBate(i.Descricao) || TagBate(i.TagId)).ToList();
                    if (batem.Count == 0) continue;
                    valor = batem.Sum(i => i.Valor);
                    itens = batem.Select(i => i.Descricao).ToList();
                }

                if (l.Categoria == CategoriaLancamento.Compartilhado)
                {
                    valor = Math.Round(valor * fator, 2, MidpointRounding.AwayFromZero);
                }
                totalDoMes += valor;
                encontrados.Add(new BuscaLancamentoDto(l.Id, competencia, l.Data, l.Descricao, l.Categoria, valor, l.CartaoId, l.TagId, itens));
            }
            porMes.Add(new BuscaMesDto(competencia, totalDoMes));
        }

        return new BuscaResultadoDto(
            texto,
            de,
            ate,
            porMes.Sum(m => m.Total),
            encontrados.Count,
            porMes,
            encontrados.OrderByDescending(e => e.Data).ThenBy(e => e.Descricao, StringComparer.CurrentCulture).ToList());
    }

    /// <summary>Meses de "de" até "ate" (inclusive), no máximo <see cref="MesService.HistoricoMaximo"/>.</summary>
    private static List<string> Periodo(string de, string ate)
    {
        Competencia.Validar(de);
        Competencia.Validar(ate);
        if (string.CompareOrdinal(de, ate) > 0)
        {
            throw new RegraDeNegocioException("O mês inicial da busca deve vir antes do mês final.");
        }

        var competencias = new List<string>();
        for (var atual = de; string.CompareOrdinal(atual, ate) <= 0; atual = Competencia.Deslocar(atual, 1))
        {
            competencias.Add(atual);
            if (competencias.Count > MesService.HistoricoMaximo)
            {
                throw new RegraDeNegocioException($"Busque em no máximo {MesService.HistoricoMaximo} meses de uma vez.");
            }
        }
        return competencias;
    }

    /// <summary>Sem acento, em minúsculas e com espaços simples: "Médico " e "medico" são a mesma coisa.</summary>
    private static string Normalizar(string texto)
    {
        var limpo = new StringBuilder(texto.Length);
        var espaco = false;
        foreach (var c in texto.Trim().Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsWhiteSpace(c))
            {
                if (!espaco) limpo.Append(' ');
                espaco = true;
                continue;
            }
            limpo.Append(char.ToLowerInvariant(c));
            espaco = false;
        }
        return limpo.ToString();
    }
}
