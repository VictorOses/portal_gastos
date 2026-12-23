using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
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
/// Todas as palavras precisam bater, em qualquer ordem, na descrição ou na tag; ou então o valor ("89,90").
/// </summary>
public partial class BuscaService(IAppDbContext db)
{
    public const int TermoMinimo = 2;
    public const int TermoMaximo = 60;

    private static readonly HashSet<string> Conectivos = ["de", "da", "do", "das", "dos", "e"];

    public async Task<BuscaResultadoDto> BuscarAsync(Guid usuarioId, string? termo, string de, string ate, CancellationToken ct)
    {
        var texto = (termo ?? string.Empty).Trim();
        if (texto.Length is < TermoMinimo or > TermoMaximo)
        {
            throw new RegraDeNegocioException($"Digite de {TermoMinimo} a {TermoMaximo} caracteres para buscar.");
        }
        return await FiltrarAsync(usuarioId, texto, de, ate, null, null, ct);
    }

    /// <summary>
    /// A mesma busca, podendo filtrar por categoria e por cartão (só a parte que está nele). Termo vazio = todos os gastos.
    /// </summary>
    public async Task<BuscaResultadoDto> FiltrarAsync(
        Guid usuarioId, string texto, string de, string ate, CategoriaLancamento? categoria, Guid? cartaoId, CancellationToken ct)
    {
        if (texto.Length > TermoMaximo) throw new RegraDeNegocioException($"Busque com até {TermoMaximo} caracteres.");
        var competencias = Periodo(de, ate);

        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .ToListAsync(ct);
        var ocultas = await db.CategoriasOcultas.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);
        // Tags removidas (inativas) continuam com nome: lançamentos antigos ainda as usam
        var tags = await db.Tags.AsNoTracking().Where(t => t.UsuarioId == usuarioId)
            .ToDictionaryAsync(t => t.Id, t => Normalizar(t.Nome).Split(' ').ToHashSet(), ct);
        var resolvedor = new ResolvedorDeMeses(meses, ocultas, await Compartilhamentos.CarregarAsync(db, usuarioId, ct));

        var procurado = Normalizar(texto);
        var palavras = Palavras(procurado);
        var valorBate = TesteDeValor(procurado);
        bool TagBate(Guid? tagId, string palavra) => tagId.HasValue && tags.TryGetValue(tagId.Value, out var nome) && nome.Contains(palavra);

        var encontrados = new List<BuscaLancamentoDto>();
        var porMes = new List<BuscaMesDto>();
        foreach (var competencia in competencias)
        {
            var mes = resolvedor.Resolver(competencia);
            var fator = mes.PercentualCompartilhado / 100m;
            var totalDoMes = 0m;

            var candidatos = mes.Lancamentos.Where(l => l.EhGasto && mes.Contabiliza(l.Categoria)).Select(l => (Lancamento: l, Recebido: (RecebidoResolvido?)null))
                .Concat((mes.Recebido?.Lancamentos ?? []).Select(l => (Lancamento: l, mes.Recebido)))
                .Where(c => categoria is null || c.Lancamento.Categoria == categoria);
            foreach (var (l, recebido) in candidatos)
            {
                decimal MinhaParte(decimal valorCheio) =>
                    recebido is not null ? recebido.ParteDe(valorCheio)
                    : l.Categoria == CategoriaLancamento.Compartilhado ? Math.Round(valorCheio * fator, 2, MidpointRounding.AwayFromZero)
                    : valorCheio;

                var descricao = Normalizar(l.Descricao);
                var valor = l.Valor;
                IReadOnlyList<string> itens = [];
                var encontrado = l;
                var bateInteiro = palavras.All(descricao.Contains) || valorBate(l.Valor) || valorBate(MinhaParte(l.Valor));
                if (!bateInteiro && l.Itens.Count == 0)
                {
                    if (!palavras.All(p => descricao.Contains(p) || TagBate(l.TagId, p))) continue;
                }
                else if (!bateInteiro)
                {
                    // Num grupo conta só os itens que batem; item sem tag própria usa a do grupo
                    var batem = l.Itens
                        .Select(i => (Item: i, Texto: Normalizar(i.Descricao)))
                        .Where(i => valorBate(i.Item.Valor)
                            || palavras.All(p => descricao.Contains(p) || i.Texto.Contains(p) || TagBate(i.Item.TagId ?? l.TagId, p)))
                        .ToList();
                    if (batem.Count == 0) continue;
                    valor = batem.Sum(i => i.Item.Valor);
                    encontrado = l with { Valor = valor, Itens = batem.Select(i => i.Item).ToList() };
                    // Todos os itens entraram só pela tag: é o grupo inteiro, não há item a destacar
                    var grupoInteiro = batem.Count == l.Itens.Count
                        && !batem.Any(i => valorBate(i.Item.Valor) || palavras.Any(i.Texto.Contains));
                    if (!grupoInteiro) itens = batem.Select(i => i.Item.Descricao).ToList();
                }

                valor = MinhaParte(valor);
                var porCartao = PorCartao(encontrado, itens, MinhaParte);
                if (cartaoId is not null)
                {
                    if (porCartao.Find(c => c.CartaoId == cartaoId) is not { } parte) continue;
                    (valor, itens, porCartao) = (parte.Valor, parte.Itens, [parte]);
                }
                totalDoMes += valor;
                encontrados.Add(new BuscaLancamentoDto(l.Id, competencia, l.Data, l.Descricao, l.Categoria, valor, l.CartaoId, l.TagId, itens, porCartao, recebido?.DeQuem));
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

    /// <summary>Separa o que foi encontrado por cartão (item sem cartão próprio usa o do grupo; sem cartão fica de fora).</summary>
    private static List<BuscaCartaoDto> PorCartao(LancamentoResolvido encontrado, IReadOnlyList<string> itens, Func<decimal, decimal> minhaParte) =>
        encontrado.Itens.Select(i => i.CartaoId ?? encontrado.CartaoId)
            .DefaultIfEmpty(encontrado.CartaoId)
            .OfType<Guid>()
            .Distinct()
            .Select(id => encontrado.ParteNoCartao(id)!)
            .Select(parte => new BuscaCartaoDto(parte.CartaoId!.Value, minhaParte(parte.Valor),
                parte.Itens.Count == encontrado.Itens.Count ? itens : parte.Itens.Select(i => i.Descricao).ToList()))
            .ToList();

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

    /// <summary>Palavras procuradas, sem "de", "da"… (a não ser que só haja elas).</summary>
    private static string[] Palavras(string procurado)
    {
        var todas = procurado.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var relevantes = todas.Where(p => !Conectivos.Contains(p)).ToArray();
        return relevantes.Length > 0 ? relevantes : todas;
    }

    /// <summary>"89,90" e "R$ 1.234,56" procuram o valor exato; "89", qualquer valor de 89,00 a 89,99.</summary>
    private static Func<decimal, bool> TesteDeValor(string procurado)
    {
        var partes = FormatoDeValor().Match(procurado);
        if (!partes.Success || !decimal.TryParse(partes.Groups[1].Value.Replace(".", ""), NumberStyles.None, CultureInfo.InvariantCulture, out var inteiro))
        {
            return _ => false;
        }
        if (!partes.Groups[2].Success) return valor => decimal.Truncate(valor) == inteiro;
        var exato = inteiro + decimal.Parse(partes.Groups[2].Value.PadRight(2, '0'), CultureInfo.InvariantCulture) / 100m;
        return valor => valor == exato;
    }

    [GeneratedRegex(@"^(?:r\$ ?)?([0-9]{1,3}(?:\.[0-9]{3})+|[0-9]+)(?:[.,]([0-9]{1,2}))?$")]
    private static partial Regex FormatoDeValor();

    /// <summary>Sem acento, em minúsculas e com espaços simples: "Médico " e "medico" são a mesma coisa.</summary>
    internal static string Normalizar(string texto)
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
