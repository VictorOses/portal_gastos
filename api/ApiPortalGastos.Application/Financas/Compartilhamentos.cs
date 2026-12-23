using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Financas;

/// <summary>Compartilhados lançados por quem divide com o usuário: ele só vê, e a parte dele entra nos gastos.</summary>
/// <param name="DeQuem">Primeiro nome de quem lança.</param>
/// <param name="MeuPercentual">O que sobra da parte de quem lança (0–100%).</param>
/// <param name="Total">Valor cheio.</param>
/// <param name="MinhaParte">Total menos a parte de quem lança: as duas sempre somam o total.</param>
public sealed record RecebidoResolvido(
    string DeQuem, decimal MeuPercentual, decimal Total, decimal MinhaParte, IReadOnlyList<LancamentoResolvido> Lancamentos)
{
    /// <summary>A parte do usuário em um valor avulso (um lançamento ou um item), em centavos.</summary>
    public decimal ParteDe(decimal valor) => Math.Round(valor * MeuPercentual / 100m, 2, MidpointRounding.AwayFromZero);
}

/// <summary>
/// As ligações de um usuário com quem divide gastos. É o único lugar em que dados de outra conta são lidos, e só os lançamentos
/// da categoria Compartilhado, sem cartão, tag e local.
/// </summary>
public sealed class Compartilhamentos
{
    private readonly Guid _usuarioId;
    private readonly IReadOnlyList<Compartilhamento> _ligacoes;
    private readonly IReadOnlyDictionary<Guid, string> _nomes;
    private readonly IReadOnlyDictionary<Guid, ResolvedorDeMeses> _donos;

    private Compartilhamentos(Guid usuarioId, IReadOnlyList<Compartilhamento> ligacoes, IReadOnlyDictionary<Guid, string> nomes,
        IReadOnlyDictionary<Guid, ResolvedorDeMeses> donos)
    {
        _usuarioId = usuarioId;
        _ligacoes = ligacoes;
        _nomes = nomes;
        _donos = donos;
    }

    /// <summary>Nulo para quem não divide com ninguém: custa só uma consulta.</summary>
    public static async Task<Compartilhamentos?> CarregarAsync(IAppDbContext db, Guid usuarioId, CancellationToken ct)
    {
        var ligacoes = await db.Compartilhamentos.AsNoTracking()
            .Where(c => c.ConvidadoId != null && (c.DonoId == usuarioId || c.ConvidadoId == usuarioId))
            .ToListAsync(ct);
        if (ligacoes.Count == 0) return null;

        var pessoas = ligacoes.Select(c => c.DonoId == usuarioId ? c.ConvidadoId!.Value : c.DonoId).Distinct().ToList();
        var nomes = await db.Usuarios.AsNoTracking().Where(u => pessoas.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => PrimeiroNome(u.Nome), ct);

        var donos = new Dictionary<Guid, ResolvedorDeMeses>();
        foreach (var donoId in ligacoes.Where(c => c.ConvidadoId == usuarioId).Select(c => c.DonoId).Distinct())
        {
            donos[donoId] = await CarregarDonoAsync(db, donoId, ct);
        }
        return new Compartilhamentos(usuarioId, ligacoes, nomes, donos);
    }

    /// <summary>O que o convidado veria de um dono em um mês (usado também na conferência, antes de aceitar).</summary>
    public static async Task<RecebidoResolvido> LerDonoAsync(IAppDbContext db, Usuario dono, string competencia, CancellationToken ct) =>
        Resolver(await CarregarDonoAsync(db, dono.Id, ct), PrimeiroNome(dono.Nome), competencia);

    /// <summary>Os compartilhados que o usuário recebe neste mês; nulo = nenhum.</summary>
    public RecebidoResolvido? Recebido(string competencia) =>
        _ligacoes.FirstOrDefault(c => c.ConvidadoId == _usuarioId && c.ValeEm(competencia)) is { } ligacao
            ? Resolver(_donos[ligacao.DonoId], _nomes[ligacao.DonoId], competencia)
            : null;

    /// <summary>Quem vê os compartilhados do usuário neste mês; nulo = ninguém.</summary>
    public string? MostradoPara(string competencia) =>
        _ligacoes.FirstOrDefault(c => c.DonoId == _usuarioId && c.ValeEm(competencia)) is { } ligacao ? _nomes[ligacao.ConvidadoId!.Value] : null;

    public static string PrimeiroNome(string nome) => nome.Trim().Split(' ')[0];

    /// <summary>Só os compartilhados saem do banco. Sem as ligações do dono: o que ele recebe de outra pessoa não passa adiante.</summary>
    private static async Task<ResolvedorDeMeses> CarregarDonoAsync(IAppDbContext db, Guid donoId, CancellationToken ct) =>
        new(await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos.Where(l => l.Categoria == CategoriaLancamento.Compartilhado)).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == donoId)
            .ToListAsync(ct));

    private static RecebidoResolvido Resolver(ResolvedorDeMeses dono, string nome, string competencia)
    {
        var mes = dono.Resolver(competencia);
        // Seção escondida no app do dono continua valendo para o convidado: por isso a soma não usa TotalDe
        var lancamentos = mes.Lancamentos.Where(l => l.Categoria == CategoriaLancamento.Compartilhado)
            .Select(l => l with
            {
                CartaoId = null, TagId = null, Local = null,
                Itens = l.Itens.Select(i => i with { CartaoId = null, TagId = null }).ToList(),
            })
            .ToList();
        var total = lancamentos.Sum(l => l.Valor);
        var parteDoDono = Math.Round(total * mes.PercentualCompartilhado / 100m, 2, MidpointRounding.AwayFromZero);
        return new RecebidoResolvido(nome, 100m - mes.PercentualCompartilhado, total, total - parteDoDono, lancamentos);
    }
}
