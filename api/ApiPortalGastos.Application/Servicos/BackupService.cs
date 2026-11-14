using System.Globalization;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Exporta/importa no mesmo formato do backup .json do front.
/// A importação é como os dados que estavam só no navegador chegam ao banco.
/// </summary>
public class BackupService(IAppDbContext db)
{
    public const string AppId = "portal-de-gastos";

    private static readonly Dictionary<string, CategoriaLancamento> CategoriasDoFront = new()
    {
        ["fixed"] = CategoriaLancamento.GastoFixo,
        ["credit"] = CategoriaLancamento.CartaoCredito,
        ["pix"] = CategoriaLancamento.Pix,
        ["extra"] = CategoriaLancamento.GastoExtra,
        ["income"] = CategoriaLancamento.Receita,
        ["shared"] = CategoriaLancamento.Compartilhado,
    };

    private static string FormatarData(DateOnly data) => data.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    public async Task<BackupArquivo> ExportarAsync(Guid usuarioId, CancellationToken ct)
    {
        var cartoes = await db.Cartoes.AsNoTracking()
            .Where(c => c.UsuarioId == usuarioId && c.Ativo)
            .OrderBy(c => c.CriadoEm)
            .ToListAsync(ct);
        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .ToListAsync(ct);
        var tags = await db.Tags.AsNoTracking()
            .Where(t => t.UsuarioId == usuarioId)
            .OrderBy(t => t.CriadoEm)
            .ToListAsync(ct);

        var resolvedor = new ResolvedorDeMeses(meses);
        var categoriaParaFront = CategoriasDoFront.ToDictionary(kv => kv.Value, kv => kv.Key);

        return new BackupArquivo
        {
            App = AppId,
            Version = 1,
            ExportedAt = DateTime.UtcNow,
            Data = new EstadoBackup
            {
                Cards = cartoes.Select(c => new CartaoBackup
                {
                    Id = c.Id.ToString(),
                    Name = c.Nome,
                    Limit = c.Limite,
                    ClosingDay = c.DiaFechamento,
                }).ToList(),
                Tags = tags.Select(t => new TagBackup
                {
                    Id = t.Id.ToString(),
                    Name = t.Nome,
                    Active = t.Ativa ? null : false,
                }).ToList(),
                MonthlyData = meses.OrderBy(m => m.Competencia, StringComparer.Ordinal).ToDictionary(
                    m => m.Competencia,
                    m => new MesBackup
                    {
                        Month = m.Competencia,
                        Salary = m.Salario,
                        CarryOverBalance = resolvedor.Resolver(m.Competencia).SaldoAnterior,
                        TargetReserve = m.ReservaDesejada,
                        SharedPercent = m.PercentualCompartilhado,
                        Transactions = m.Lancamentos.OrderBy(l => l.Data).Select(l => new LancamentoBackup
                        {
                            Id = l.Id.ToString(),
                            Description = l.Descricao,
                            Value = l.Valor,
                            Date = FormatarData(l.Data),
                            Category = categoriaParaFront[l.Categoria],
                            CardId = l.CartaoId?.ToString(),
                            TotalInstallments = l.TotalParcelas,
                            CurrentInstallment = l.ParcelaAtual,
                            Items = l.Itens.Count == 0 ? null : l.Itens.OrderBy(i => i.Data).Select(i => new ItemBackup
                            {
                                Description = i.Descricao,
                                Value = i.Valor,
                                Date = FormatarData(i.Data),
                                TagId = i.TagId?.ToString(),
                            }).ToList(),
                            Recurring = l.Recorrente ? true : null,
                            TagId = l.TagId?.ToString(),
                        }).ToList(),
                    }),
            },
        };
    }

    /// <param name="substituir">Sem isto, só importa em conta vazia (evita apagar dados por engano).</param>
    public async Task<ImportacaoResultadoDto> ImportarAsync(Guid usuarioId, BackupArquivo arquivo, bool substituir, CancellationToken ct)
    {
        var estado = arquivo.Estado ?? throw new RegraDeNegocioException("O arquivo não parece ser um backup do Portal de Gastos.");

        var temDados = await db.Meses.AnyAsync(m => m.UsuarioId == usuarioId, ct)
            || await db.Cartoes.AnyAsync(c => c.UsuarioId == usuarioId, ct);
        if (temDados && !substituir)
        {
            throw new ConflitoException("Sua conta já tem dados. Confirme a substituição para importar este backup.");
        }

        var ignorados = new List<string>();
        var (cartoes, idsDosCartoes) = MapearCartoes(usuarioId, estado);
        // Backup sem tags (versões antigas): a conta mantém as tags que já tem
        var tags = estado.Tags is null ? null : MapearTags(usuarioId, estado.Tags);
        var idsDasTags = tags?.ToDictionary(t => t.IdNoBackup, t => t.Tag.Id) ?? [];
        var meses = MapearMeses(usuarioId, estado, idsDosCartoes, cartoes, idsDasTags, ignorados);

        if (temDados)
        {
            db.Meses.RemoveRange(await db.Meses.Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
                .Where(m => m.UsuarioId == usuarioId).ToListAsync(ct));
            db.Cartoes.RemoveRange(await db.Cartoes.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        }
        if (tags is not null)
        {
            db.Tags.RemoveRange(await db.Tags.Where(t => t.UsuarioId == usuarioId).ToListAsync(ct));
            db.Tags.AddRange(tags.Select(t => t.Tag));
        }
        db.Cartoes.AddRange(cartoes);
        db.Meses.AddRange(meses);
        // Um único SaveChanges: apagar os dados antigos e gravar os novos acontece numa só transação
        await db.SaveChangesAsync(ct);

        return new ImportacaoResultadoDto(meses.Count, meses.Sum(m => m.Lancamentos.Count), cartoes.Count(c => c.Ativo), ignorados);
    }

    private static (List<Cartao> Cartoes, Dictionary<string, Guid> Ids) MapearCartoes(Guid usuarioId, EstadoBackup estado)
    {
        var cartoes = new List<Cartao>();
        var ids = new Dictionary<string, Guid>();
        foreach (var c in estado.Cards)
        {
            try
            {
                var cartao = new Cartao(usuarioId, c.Name, c.Limit, Math.Clamp(c.ClosingDay, 1, 31));
                cartoes.Add(cartao);
                ids[c.Id] = cartao.Id;
            }
            catch (RegraDeNegocioException e)
            {
                throw new RegraDeNegocioException($"Cartão \"{c.Name}\": {e.Message}");
            }
        }
        return (cartoes, ids);
    }

    private static List<(string IdNoBackup, Tag Tag)> MapearTags(Guid usuarioId, List<TagBackup> tagsDoBackup)
    {
        var tags = new List<(string, Tag)>();
        foreach (var t in tagsDoBackup.DistinctBy(t => t.Id))
        {
            try
            {
                var tag = new Tag(usuarioId, t.Name);
                if (t.Active == false) tag.Inativar();
                tags.Add((t.Id, tag));
            }
            catch (RegraDeNegocioException e)
            {
                throw new RegraDeNegocioException($"Tag \"{t.Name}\": {e.Message}");
            }
        }
        return tags;
    }

    /// <summary>Tag que não está no backup é descartada (o lançamento fica sem tag).</summary>
    private static Guid? ResolverTag(string? tagId, Dictionary<string, Guid> ids) =>
        tagId is not null && ids.TryGetValue(tagId, out var id) ? id : null;

    private static List<MesFinanceiro> MapearMeses(
        Guid usuarioId, EstadoBackup estado, Dictionary<string, Guid> idsDosCartoes, List<Cartao> cartoes,
        Dictionary<string, Guid> idsDasTags, List<string> ignorados)
    {
        var meses = new List<MesFinanceiro>();
        foreach (var (competencia, m) in estado.MonthlyData.OrderBy(kv => kv.Key, StringComparer.Ordinal))
        {
            MesFinanceiro mes;
            try
            {
                mes = new MesFinanceiro(usuarioId, competencia, m.Salary, m.TargetReserve,
                    m.SharedPercent ?? MesFinanceiro.PercentualCompartilhadoPadrao);
            }
            catch (RegraDeNegocioException e)
            {
                throw new RegraDeNegocioException($"Mês {competencia}: {e.Message}");
            }

            foreach (var t in m.Transactions)
            {
                try
                {
                    if (!CategoriasDoFront.TryGetValue(t.Category, out var categoria))
                    {
                        throw new RegraDeNegocioException($"categoria desconhecida \"{t.Category}\".");
                    }
                    var cartaoId = ResolverCartao(usuarioId, t.CardId, idsDosCartoes, cartoes);
                    // Entradas nunca têm cartão no app; descarta vínculos inconsistentes
                    if (categoria == CategoriaLancamento.Receita) cartaoId = null;

                    var data = LerData(t.Date, competencia);
                    var itens = t.Items?.Select(i => new DadosItem(i.Description, i.Value, LerData(i.Date, competencia),
                        TagId: ResolverTag(i.TagId, idsDasTags))).ToList();
                    mes.AdicionarLancamento(categoria, new DadosLancamento(
                        t.Description, t.Value, data, cartaoId, t.CurrentInstallment, t.TotalInstallments, itens,
                        Recorrente: categoria is CategoriaLancamento.GastoFixo or CategoriaLancamento.Compartilhado && t.Recurring == true,
                        TagId: ResolverTag(t.TagId, idsDasTags)));
                }
                catch (RegraDeNegocioException e)
                {
                    ignorados.Add($"{competencia} • \"{t.Description}\": {e.Message}");
                }
            }
            meses.Add(mes);
        }
        return meses;
    }

    /// <summary>
    /// Lançamentos de cartões que já tinham sido excluídos no front ganham um cartão inativo
    /// "Cartão removido", para não perder o vínculo nem a regra de que crédito exige cartão.
    /// </summary>
    private static Guid? ResolverCartao(Guid usuarioId, string? cardId, Dictionary<string, Guid> ids, List<Cartao> cartoes)
    {
        if (string.IsNullOrEmpty(cardId)) return null;
        if (ids.TryGetValue(cardId, out var id)) return id;

        var removido = new Cartao(usuarioId, "Cartão removido", 0, 1);
        removido.Inativar();
        cartoes.Add(removido);
        ids[cardId] = removido.Id;
        return removido.Id;
    }

    /// <summary>Aceita "yyyy-MM-dd" e ISO completo (formato antigo do front); datas fora do mês são trazidas para dentro dele.</summary>
    private static DateOnly LerData(string valor, string competencia)
    {
        DateOnly data;
        if (DateOnly.TryParseExact(valor, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var soData))
        {
            data = soData;
        }
        else if (DateTimeOffset.TryParse(valor, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dataHora))
        {
            data = DateOnly.FromDateTime(dataHora.ToLocalTime().DateTime);
        }
        else
        {
            data = Competencia.PrimeiroDia(competencia);
        }
        return Competencia.Contem(competencia, data) ? data : Competencia.MesmoDiaEm(data, competencia);
    }
}
