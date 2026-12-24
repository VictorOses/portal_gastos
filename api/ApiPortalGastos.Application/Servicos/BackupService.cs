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
            .Where(c => c.UsuarioId == usuarioId)
            .OrderBy(c => c.CriadoEm)
            .ToListAsync(ct);
        var identificacoes = (await db.IdentificacoesDeCartao.AsNoTracking()
            .Where(i => i.UsuarioId == usuarioId)
            .OrderBy(i => i.CriadoEm)
            .ToListAsync(ct)).ToLookup(i => i.CartaoId, i => i.Texto);
        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .ToListAsync(ct);
        var tags = await db.Tags.AsNoTracking()
            .Where(t => t.UsuarioId == usuarioId)
            .OrderBy(t => t.CriadoEm)
            .ToListAsync(ct);
        var ocultas = await db.CategoriasOcultas.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);
        var apelidos = await db.ApelidosDeLoja.AsNoTracking()
            .Where(a => a.UsuarioId == usuarioId)
            .OrderBy(a => a.CriadoEm)
            .ToListAsync(ct);

        var resolvedor = new ResolvedorDeMeses(meses, ocultas);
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
                    Active = c.Ativo ? null : false,
                    Identifiers = identificacoes[c.Id].ToList(),
                }).ToList(),
                Tags = tags.Select(t => new TagBackup
                {
                    Id = t.Id.ToString(),
                    Name = t.Nome,
                    Active = t.Ativa ? null : false,
                }).ToList(),
                HiddenCategories = ocultas.ToDictionary(o => categoriaParaFront[o.Categoria], o => o.APartirDe),
                StoreAliases = apelidos.Select(a => new ApelidoBackup
                {
                    Description = a.Descricao,
                    NameInApp = a.NomeNoApp,
                    Category = a.Categoria is { } categoria ? categoriaParaFront[categoria] : null,
                    TagId = a.TagId?.ToString(),
                    Ignore = a.Ignorar ? true : null,
                }).ToList(),
                MonthlyData = meses.OrderBy(m => m.Competencia, StringComparer.Ordinal).ToDictionary(
                    m => m.Competencia,
                    m => new MesBackup
                    {
                        Month = m.Competencia,
                        Salary = m.Salario,
                        CarryOverBalance = resolvedor.Resolver(m.Competencia).SaldoAnterior,
                        PreviousBalance = m.SaldoAnteriorInformado,
                        Note = m.Nota,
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
                                CardId = i.CartaoId?.ToString(),
                            }).ToList(),
                            Recurring = l.Recorrente ? true : null,
                            TagId = l.TagId?.ToString(),
                            Place = l.Local,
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
        var identificacoes = MapearIdentificacoes(usuarioId, estado, idsDosCartoes, ignorados);
        // Backup sem tags (versões antigas): a conta mantém as tags que já tem
        var tags = estado.Tags is null ? null : MapearTags(usuarioId, estado.Tags);
        var idsDasTags = tags?.ToDictionary(t => t.IdNoBackup, t => t.Tag.Id) ?? [];
        var meses = MapearMeses(usuarioId, estado, idsDosCartoes, cartoes, idsDasTags, ignorados);
        // Backups antigos não trazem estes dois: a conta mantém os que já tem
        var ocultas = estado.HiddenCategories is null ? null : MapearOcultas(usuarioId, estado.HiddenCategories, ignorados);
        var apelidos = estado.StoreAliases is null ? null : MapearApelidos(usuarioId, estado.StoreAliases, idsDasTags, ignorados);

        if (temDados)
        {
            db.Meses.RemoveRange(await db.Meses.Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
                .Where(m => m.UsuarioId == usuarioId).ToListAsync(ct));
            db.IdentificacoesDeCartao.RemoveRange(await db.IdentificacoesDeCartao.Where(i => i.UsuarioId == usuarioId).ToListAsync(ct));
            db.Cartoes.RemoveRange(await db.Cartoes.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        }
        if (tags is not null)
        {
            db.Tags.RemoveRange(await db.Tags.Where(t => t.UsuarioId == usuarioId).ToListAsync(ct));
            db.Tags.AddRange(tags.Select(t => t.Tag));
        }
        if (ocultas is not null) await SubstituirOcultasAsync(usuarioId, ocultas, ct);
        if (apelidos is not null)
        {
            db.ApelidosDeLoja.RemoveRange(await db.ApelidosDeLoja.Where(a => a.UsuarioId == usuarioId).ToListAsync(ct));
            db.ApelidosDeLoja.AddRange(apelidos);
        }
        db.Cartoes.AddRange(cartoes);
        db.IdentificacoesDeCartao.AddRange(identificacoes);
        db.Meses.AddRange(meses);
        // Um único SaveChanges: apagar os dados antigos e gravar os novos acontece numa só transação
        await db.SaveChangesAsync(ct);

        return new ImportacaoResultadoDto(meses.Count, meses.Sum(m => m.Lancamentos.Count), cartoes.Count(c => c.Ativo), ignorados);
    }

    /// <summary>Atualiza no lugar as que já existem: a chave é (usuário, categoria), então apagar e recriar colidiria.</summary>
    private async Task SubstituirOcultasAsync(Guid usuarioId, List<CategoriaOculta> novas, CancellationToken ct)
    {
        var atuais = await db.CategoriasOcultas.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);
        db.CategoriasOcultas.RemoveRange(atuais.Where(a => novas.All(n => n.Categoria != a.Categoria)));
        foreach (var nova in novas)
        {
            var atual = atuais.FirstOrDefault(a => a.Categoria == nova.Categoria);
            if (atual is null) db.CategoriasOcultas.Add(nova);
            else atual.AlterarInicio(nova.APartirDe);
        }
    }

    private static CategoriaLancamento LerCategoria(string categoria) =>
        CategoriasDoFront.TryGetValue(categoria, out var valor)
            ? valor
            : throw new RegraDeNegocioException($"categoria desconhecida \"{categoria}\".");

    private static List<CategoriaOculta> MapearOcultas(Guid usuarioId, Dictionary<string, string> doBackup, List<string> ignorados)
    {
        var ocultas = new List<CategoriaOculta>();
        foreach (var (categoria, aPartirDe) in doBackup)
        {
            try
            {
                ocultas.Add(new CategoriaOculta(usuarioId, LerCategoria(categoria), aPartirDe));
            }
            catch (RegraDeNegocioException e)
            {
                ignorados.Add($"Categoria escondida \"{categoria}\": {e.Message}");
            }
        }
        return ocultas;
    }

    private static List<ApelidoDeLoja> MapearApelidos(
        Guid usuarioId, List<ApelidoBackup> doBackup, Dictionary<string, Guid> idsDasTags, List<string> ignorados)
    {
        var apelidos = new List<ApelidoDeLoja>();
        foreach (var a in doBackup)
        {
            try
            {
                var apelido = new ApelidoDeLoja(usuarioId, a.Description);
                if (!string.IsNullOrWhiteSpace(a.NameInApp))
                {
                    apelido.Vincular(a.NameInApp, a.Category is null ? null : LerCategoria(a.Category), ResolverTag(a.TagId, idsDasTags));
                }
                if (a.Ignore == true) apelido.IgnorarSempre();
                apelidos.Add(apelido);
            }
            catch (RegraDeNegocioException e)
            {
                ignorados.Add($"Nome da conciliação \"{a.Description}\": {e.Message}");
            }
        }
        // Só existe um vínculo por loja
        return apelidos.DistinctBy(a => a.Chave).ToList();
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
                if (c.Active == false) cartao.Inativar();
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

    /// <summary>Repetida em dois cartões: fica com o primeiro ativo.</summary>
    private static List<IdentificacaoDeCartao> MapearIdentificacoes(Guid usuarioId, EstadoBackup estado, Dictionary<string, Guid> idsDosCartoes, List<string> ignorados)
    {
        var identificacoes = new List<IdentificacaoDeCartao>();
        foreach (var c in estado.Cards.OrderBy(c => c.Active == false))
        {
            foreach (var texto in c.Identifiers ?? [])
            {
                try
                {
                    identificacoes.Add(new IdentificacaoDeCartao(usuarioId, idsDosCartoes[c.Id], texto));
                }
                catch (RegraDeNegocioException e)
                {
                    ignorados.Add($"Identificação do cartão \"{c.Name}\": {e.Message}");
                }
            }
        }
        return identificacoes.DistinctBy(i => i.Chave).ToList();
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
                mes.DefinirSaldoAnteriorInformado(m.PreviousBalance);
                mes.DefinirNota(m.Note);
            }
            catch (RegraDeNegocioException e)
            {
                throw new RegraDeNegocioException($"Mês {competencia}: {e.Message}");
            }

            foreach (var t in m.Transactions)
            {
                try
                {
                    var categoria = LerCategoria(t.Category);
                    // Entradas nunca têm cartão no app; descarta vínculos inconsistentes
                    Guid? Cartao(string? cardId) =>
                        categoria == CategoriaLancamento.Receita ? null : ResolverCartao(usuarioId, cardId, idsDosCartoes, cartoes);

                    var data = LerData(t.Date, competencia);
                    var itens = t.Items?.Select(i => new DadosItem(i.Description, i.Value, LerData(i.Date, competencia),
                        TagId: ResolverTag(i.TagId, idsDasTags), CartaoId: Cartao(i.CardId))).ToList();
                    mes.AdicionarLancamento(categoria, new DadosLancamento(
                        t.Description, t.Value, data, Cartao(t.CardId), t.CurrentInstallment, t.TotalInstallments, itens,
                        Recorrente: categoria is CategoriaLancamento.GastoFixo or CategoriaLancamento.Compartilhado && t.Recurring == true,
                        TagId: ResolverTag(t.TagId, idsDasTags),
                        Local: t.Place));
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
    /// Lançamentos de cartões que não vieram no arquivo (backups antigos não traziam os removidos) ganham um cartão inativo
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
