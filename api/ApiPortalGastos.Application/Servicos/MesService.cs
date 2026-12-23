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
/// Meses e lançamentos. Toda escrita em um mês não salvo primeiro o "materializa"
/// (grava o mês derivado com os mesmos IDs que o front já recebeu) e depois aplica a alteração.
/// Cada operação devolve o mês recalculado, para o front só substituir o que mostra.
/// </summary>
public class MesService(IAppDbContext db)
{
    public const int HistoricoMaximo = 24;

    public async Task<MesDto> ObterAsync(Guid usuarioId, string competencia, CancellationToken ct)
    {
        var resolvedor = await CriarResolvedorAsync(usuarioId, ct);
        return await MontarDtoAsync(usuarioId, resolvedor.Resolver(competencia), ct);
    }

    public async Task<IReadOnlyList<HistoricoItemDto>> HistoricoAsync(Guid usuarioId, string ate, int quantidade, CancellationToken ct)
    {
        Competencia.Validar(ate);
        if (quantidade is < 1 or > HistoricoMaximo)
        {
            throw new RegraDeNegocioException($"A quantidade de meses deve estar entre 1 e {HistoricoMaximo}.");
        }

        var resolvedor = await CriarResolvedorAsync(usuarioId, ct);
        var itens = Enumerable.Range(0, quantidade)
            .Select(i => resolvedor.Resolver(Competencia.Deslocar(ate, i - quantidade + 1)))
            .Select(m => new HistoricoItemDto(m.Competencia, m.Entradas, m.Gastos, m.Totais.Saldo))
            .ToList();

        // Ignora os meses iniciais sem movimentação
        return itens.SkipWhile(i => i.Entradas == 0 && i.Gastos == 0).ToList();
    }

    public Task<MesDto> AtualizarAsync(Guid usuarioId, string competencia, AtualizarMesRequest request, CancellationToken ct) =>
        AlterarAsync(usuarioId, competencia, ct, mes =>
        {
            if (request.Salario.HasValue) mes.DefinirSalario(request.Salario.Value);
            if (request.ReservaDesejada.HasValue) mes.DefinirReserva(request.ReservaDesejada.Value);
            if (request.PercentualCompartilhado.HasValue) mes.DefinirPercentualCompartilhado(request.PercentualCompartilhado.Value);
            if (request.SaldoAnteriorInformado.HasValue) mes.DefinirSaldoAnteriorInformado(request.SaldoAnteriorInformado.Value);
            if (request.Nota is not null) mes.DefinirNota(request.Nota);
            return Task.FromResult<Mudanca?>(null);
        });

    public Task<MesDto> AdicionarLancamentoAsync(Guid usuarioId, string competencia, NovoLancamentoRequest request, CancellationToken ct) =>
        AlterarAsync(usuarioId, competencia, ct, async mes =>
        {
            var categoria = request.Categoria ?? throw new RegraDeNegocioException("Informe a categoria.");
            await ValidarCartoesAsync(usuarioId, CartoesDe(request.CartaoId, request.Itens), cartoesAtuais: [], ct);
            await ValidarTagsAsync(usuarioId, TagsDe(request.TagId, request.Itens), tagsAtuais: [], ct);
            var novo = mes.AdicionarLancamento(categoria, new DadosLancamento(
                request.Descricao, request.Valor, request.Data, request.CartaoId, request.ParcelaAtual, request.TotalParcelas,
                ParaItens(request.Itens), request.Recorrente, request.TagId, request.Local));
            return new Mudanca(Antes: null, Depois: LancamentoResolvido.De(novo));
        });

    private static List<DadosItem>? ParaItens(IReadOnlyList<ItemLancamentoRequest>? itens) =>
        itens?.Select(i => new DadosItem(i.Descricao, i.Valor, i.Data, TagId: i.TagId, CartaoId: i.CartaoId)).ToList();

    private static IEnumerable<Guid?> TagsDe(Guid? tagId, IReadOnlyList<ItemLancamentoRequest>? itens) =>
        [tagId, .. (itens ?? []).Select(i => i.TagId)];

    private static IEnumerable<Guid?> CartoesDe(Guid? cartaoId, IReadOnlyList<ItemLancamentoRequest>? itens) =>
        [cartaoId, .. (itens ?? []).Select(i => i.CartaoId)];

    public Task<MesDto> AtualizarLancamentoAsync(Guid usuarioId, string competencia, Guid lancamentoId, AtualizarLancamentoRequest request, CancellationToken ct) =>
        AlterarAsync(usuarioId, competencia, ct, async mes =>
        {
            var atual = mes.Lancamentos.FirstOrDefault(l => l.Id == lancamentoId)
                ?? throw new NaoEncontradoException("Lançamento não encontrado neste mês.");
            await ValidarCartoesAsync(usuarioId, CartoesDe(request.CartaoId, request.Itens), [atual.CartaoId, .. atual.Itens.Select(i => i.CartaoId)], ct);
            await ValidarTagsAsync(usuarioId, TagsDe(request.TagId, request.Itens), [atual.TagId, .. atual.Itens.Select(i => i.TagId)], ct);
            var antes = LancamentoResolvido.De(atual);
            var depois = mes.AtualizarLancamento(lancamentoId, new DadosLancamento(
                request.Descricao, request.Valor, request.Data, request.CartaoId, request.ParcelaAtual, request.TotalParcelas,
                ParaItens(request.Itens), request.Recorrente, request.TagId, request.Local ?? atual.Local), request.Categoria);
            return new Mudanca(antes, LancamentoResolvido.De(depois));
        });

    public Task<MesDto> RemoverLancamentoAsync(Guid usuarioId, string competencia, Guid lancamentoId, CancellationToken ct) =>
        AlterarAsync(usuarioId, competencia, ct, mes =>
        {
            var removido = mes.Lancamentos.FirstOrDefault(l => l.Id == lancamentoId);
            mes.RemoverLancamento(lancamentoId);
            return Task.FromResult<Mudanca?>(new Mudanca(LancamentoResolvido.De(removido!), Depois: null));
        });

    /// <summary>Lançamento antes e depois da alteração, para os meses seguintes já salvos acompanharem.</summary>
    private sealed record Mudanca(LancamentoResolvido? Antes, LancamentoResolvido? Depois);

    /// <param name="alteracao">Devolve o que mudou em um lançamento (nulo = a alteração é só deste mês).</param>
    private async Task<MesDto> AlterarAsync(Guid usuarioId, string competencia, CancellationToken ct, Func<MesFinanceiro, Task<Mudanca?>> alteracao)
    {
        Competencia.Validar(competencia);
        var meses = await CarregarMesesAsync(usuarioId, rastrear: true, ct);
        var mes = meses.FirstOrDefault(m => m.Competencia == competencia) ?? Materializar(usuarioId, competencia, meses);

        var todos = meses.Append(mes).Distinct().ToList();

        if (await alteracao(mes) is { } mudanca)
        {
            PropagadorDeLancamentos.Propagar(competencia, mudanca.Antes, mudanca.Depois, todos);
        }
        await db.SaveChangesAsync(ct);

        var resolvedor = new ResolvedorDeMeses(todos, await CarregarOcultasAsync(usuarioId, ct), await Compartilhamentos.CarregarAsync(db, usuarioId, ct));
        return await MontarDtoAsync(usuarioId, resolvedor.Resolver(competencia), ct);
    }

    /// <summary>
    /// Esconde a categoria a partir desta competência: os lançamentos ficam salvos, mas deixam de contar
    /// neste mês e nos seguintes. Se ela já estava escondida, passa a valer a partir desta competência.
    /// </summary>
    public async Task<MesDto> OcultarCategoriaAsync(Guid usuarioId, string competencia, CategoriaLancamento categoria, CancellationToken ct)
    {
        Competencia.Validar(competencia);
        var existente = await db.CategoriasOcultas.FirstOrDefaultAsync(c => c.UsuarioId == usuarioId && c.Categoria == categoria, ct);
        if (existente is null) db.CategoriasOcultas.Add(new CategoriaOculta(usuarioId, categoria, competencia));
        else existente.AlterarInicio(competencia);
        await db.SaveChangesAsync(ct);
        return await ObterAsync(usuarioId, competencia, ct);
    }

    /// <summary>Mostra a categoria de novo: os lançamentos dela voltam a contar em todos os meses.</summary>
    public async Task<MesDto> MostrarCategoriaAsync(Guid usuarioId, string competencia, CategoriaLancamento categoria, CancellationToken ct)
    {
        Competencia.Validar(competencia);
        var existente = await db.CategoriasOcultas.FirstOrDefaultAsync(c => c.UsuarioId == usuarioId && c.Categoria == categoria, ct);
        if (existente is not null)
        {
            db.CategoriasOcultas.Remove(existente);
            await db.SaveChangesAsync(ct);
        }
        return await ObterAsync(usuarioId, competencia, ct);
    }

    /// <summary>
    /// Apaga o que foi salvo neste mês (salário, reserva, % compartilhado, saldo anterior informado e
    /// todos os lançamentos). Ele volta a ser derivado automaticamente do mês anterior, como um mês
    /// nunca editado. Se o mês não estava salvo, não faz nada.
    /// </summary>
    public async Task<MesDto> ResetarAsync(Guid usuarioId, string competencia, CancellationToken ct)
    {
        Competencia.Validar(competencia);
        var meses = await CarregarMesesAsync(usuarioId, rastrear: true, ct);
        var mes = meses.FirstOrDefault(m => m.Competencia == competencia);
        if (mes is not null)
        {
            db.Meses.Remove(mes);
            await db.SaveChangesAsync(ct);
            meses.Remove(mes);
        }

        var resolvedor = new ResolvedorDeMeses(meses, await CarregarOcultasAsync(usuarioId, ct), await Compartilhamentos.CarregarAsync(db, usuarioId, ct));
        return await MontarDtoAsync(usuarioId, resolvedor.Resolver(competencia), ct);
    }

    private MesFinanceiro Materializar(Guid usuarioId, string competencia, IEnumerable<MesFinanceiro> mesesSalvos)
    {
        var derivado = new ResolvedorDeMeses(mesesSalvos).Resolver(competencia);
        var mes = new MesFinanceiro(usuarioId, competencia, derivado.Salario, derivado.ReservaDesejada, derivado.PercentualCompartilhado);
        foreach (var l in derivado.Lancamentos)
        {
            var itens = l.Itens.Select(i => new DadosItem(i.Descricao, i.Valor, i.Data, i.Id, i.TagId, i.CartaoId)).ToList();
            mes.AdicionarLancamento(l.Categoria,
                new DadosLancamento(l.Descricao, l.Valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas, itens, l.Recorrente, l.TagId), l.Id);
        }
        db.Meses.Add(mes);
        return mes;
    }

    /// <summary>Novo vínculo precisa ser com um cartão ativo do próprio usuário; manter os que o lançamento já tinha sempre é permitido.</summary>
    private async Task ValidarCartoesAsync(Guid usuarioId, IEnumerable<Guid?> cartoes, IEnumerable<Guid?> cartoesAtuais, CancellationToken ct)
    {
        var novos = cartoes.OfType<Guid>().Except(cartoesAtuais.OfType<Guid>()).Distinct().ToList();
        if (novos.Count == 0) return;
        var validos = await db.Cartoes.CountAsync(c => novos.Contains(c.Id) && c.UsuarioId == usuarioId && c.Ativo, ct);
        if (validos != novos.Count) throw new RegraDeNegocioException("Cartão não encontrado.");
    }

    /// <summary>Tags novas precisam ser tags ativas do próprio usuário; manter as que o lançamento já tinha sempre é permitido.</summary>
    private async Task ValidarTagsAsync(Guid usuarioId, IEnumerable<Guid?> tags, IEnumerable<Guid?> tagsAtuais, CancellationToken ct)
    {
        var novas = tags.OfType<Guid>().Except(tagsAtuais.OfType<Guid>()).Distinct().ToList();
        if (novas.Count == 0) return;
        var validas = await db.Tags.CountAsync(t => novas.Contains(t.Id) && t.UsuarioId == usuarioId && t.Ativa, ct);
        if (validas != novas.Count) throw new RegraDeNegocioException("Tag não encontrada.");
    }

    private async Task<ResolvedorDeMeses> CriarResolvedorAsync(Guid usuarioId, CancellationToken ct) =>
        new(await CarregarMesesAsync(usuarioId, rastrear: false, ct), await CarregarOcultasAsync(usuarioId, ct), await Compartilhamentos.CarregarAsync(db, usuarioId, ct));

    private Task<List<CategoriaOculta>> CarregarOcultasAsync(Guid usuarioId, CancellationToken ct) =>
        db.CategoriasOcultas.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);

    private Task<List<MesFinanceiro>> CarregarMesesAsync(Guid usuarioId, bool rastrear, CancellationToken ct)
    {
        var query = db.Meses.Include(m => m.Lancamentos).ThenInclude(l => l.Itens).Where(m => m.UsuarioId == usuarioId);
        return (rastrear ? query : query.AsNoTracking()).ToListAsync(ct);
    }

    private async Task<MesDto> MontarDtoAsync(Guid usuarioId, MesResolvido mes, CancellationToken ct)
    {
        var cartoesAtivos = await db.Cartoes.AsNoTracking()
            .Where(c => c.UsuarioId == usuarioId && c.Ativo)
            .Select(c => c.Id)
            .ToListAsync(ct);

        var usoCartoes = cartoesAtivos.ToDictionary(
            id => id,
            id => mes.Lancamentos.Where(l => l.EhGasto && mes.Contabiliza(l.Categoria)).Sum(l => l.ParteNoCartao(id)?.Valor ?? 0m));

        var lancamentos = mes.Lancamentos
            .OrderByDescending(l => l.Data)
            .Select(LancamentoDto.De)
            .ToList();

        return new MesDto(mes.Competencia, mes.Salvo, mes.Salario, mes.ReservaDesejada, mes.PercentualCompartilhado,
            mes.SaldoAnterior, mes.SaldoAnteriorInformadoPeloUsuario, mes.Totais, lancamentos, usoCartoes, mes.CategoriasOcultas.Order().ToList(), mes.Nota,
            mes.CompartilhadoCom, mes.Recebido is null ? null : RecebidoDto.De(mes.Recebido));
    }
}
