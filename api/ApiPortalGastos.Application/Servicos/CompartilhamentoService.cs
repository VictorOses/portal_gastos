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
/// Dividir gastos com outra conta: gerar o código, conferir, aceitar e parar. Uma pessoa por vez em cada direção.
/// O que o convidado vê é montado em <see cref="Compartilhamentos"/>; aqui nenhum lançamento é gravado.
/// </summary>
public class CompartilhamentoService(IAppDbContext db, TimeProvider? relogio = null)
{
    private DateTime Agora => (relogio ?? TimeProvider.System).GetUtcNow().UtcDateTime;

    /// <summary>Horário de Brasília: na última noite do mês o servidor (UTC) já está no mês seguinte.</summary>
    private string MesAtual => Competencia.De(DateOnly.FromDateTime(Agora.AddHours(-3)));

    public async Task<CompartilhamentoDto> ObterAsync(Guid usuarioId, CancellationToken ct)
    {
        var abertos = await db.Compartilhamentos.AsNoTracking()
            .Where(c => c.Fim == null && (c.DonoId == usuarioId || c.ConvidadoId == usuarioId))
            .ToListAsync(ct);
        var meu = abertos.Find(c => c.DonoId == usuarioId);
        var recebido = abertos.Find(c => c.ConvidadoId == usuarioId);
        var agora = Agora;

        return new CompartilhamentoDto(
            meu?.CodigoValido(agora) == true ? new ConviteDto(meu.Codigo!, meu.CodigoExpiraEm!.Value) : null,
            await PessoaAsync(meu?.ConvidadoId, meu, ct),
            await PessoaAsync(recebido?.DonoId, recebido, ct));
    }

    /// <summary>Gera um código; o anterior, se houver, deixa de valer.</summary>
    public async Task<CompartilhamentoDto> GerarCodigoAsync(Guid usuarioId, CancellationToken ct)
    {
        var meu = await MeuAsync(usuarioId, ct);
        if (meu is null) db.Compartilhamentos.Add(new Compartilhamento(usuarioId, Agora));
        else meu.GerarCodigo(Agora);
        await db.SaveChangesAsync(ct);
        return await ObterAsync(usuarioId, ct);
    }

    public async Task<CompartilhamentoDto> CancelarCodigoAsync(Guid usuarioId, CancellationToken ct)
    {
        if (await MeuAsync(usuarioId, ct) is { ConvidadoId: null } convite)
        {
            db.Compartilhamentos.Remove(convite);
            await db.SaveChangesAsync(ct);
        }
        return await ObterAsync(usuarioId, ct);
    }

    public async Task<PreviaDoCompartilhamentoDto> ConferirAsync(Guid usuarioId, CodigoDeCompartilhamentoRequest request, CancellationToken ct)
    {
        var convite = await AcharConviteAsync(usuarioId, request.Codigo, ct);
        var dono = await db.Usuarios.AsNoTracking().FirstAsync(u => u.Id == convite.DonoId, ct);
        var competencia = MesAtual;
        var recebido = await Compartilhamentos.LerDonoAsync(db, dono, competencia, ct);

        var meses = await db.Meses.AsNoTracking().Include(m => m.Lancamentos).ThenInclude(l => l.Itens).Where(m => m.UsuarioId == usuarioId).ToListAsync(ct);
        var nomes = recebido.Lancamentos.Select(l => BuscaService.Normalizar(l.Descricao)).ToHashSet();
        var parecidos = new ResolvedorDeMeses(meses).Resolver(competencia).Lancamentos
            .Where(l => l.EhGasto && nomes.Contains(BuscaService.Normalizar(l.Descricao)))
            .Select(l => new GastoParecidoDto(l.Descricao, l.Valor))
            .ToList();
        return new PreviaDoCompartilhamentoDto(recebido.DeQuem, competencia, recebido.MeuPercentual, recebido.Total, recebido.MinhaParte, parecidos);
    }

    /// <summary>Os gastos passam a aparecer (e a contar) a partir do mês atual.</summary>
    public async Task<CompartilhamentoDto> AceitarAsync(Guid usuarioId, CodigoDeCompartilhamentoRequest request, CancellationToken ct)
    {
        var convite = await AcharConviteAsync(usuarioId, request.Codigo, ct);
        convite.Aceitar(usuarioId, MesAtual);
        await db.SaveChangesAsync(ct);
        return await ObterAsync(usuarioId, ct);
    }

    /// <summary>O usuário deixa de mostrar os compartilhados dele.</summary>
    public async Task<CompartilhamentoDto> PararDeMostrarAsync(Guid usuarioId, CancellationToken ct) =>
        await EncerrarAsync(usuarioId, await MeuAsync(usuarioId, ct), ct);

    /// <summary>O usuário deixa de ver os compartilhados de quem dividia com ele.</summary>
    public async Task<CompartilhamentoDto> PararDeVerAsync(Guid usuarioId, CancellationToken ct) =>
        await EncerrarAsync(usuarioId, await db.Compartilhamentos.FirstOrDefaultAsync(c => c.ConvidadoId == usuarioId && c.Fim == null, ct), ct);

    private async Task<CompartilhamentoDto> EncerrarAsync(Guid usuarioId, Compartilhamento? ligacao, CancellationToken ct)
    {
        if (ligacao is { ConvidadoId: not null })
        {
            ligacao.Encerrar(MesAtual);
            // Começou e terminou no mesmo mês: não valeu em mês nenhum
            if (string.CompareOrdinal(ligacao.Fim, ligacao.Inicio) <= 0) db.Compartilhamentos.Remove(ligacao);
            await db.SaveChangesAsync(ct);
        }
        return await ObterAsync(usuarioId, ct);
    }

    /// <summary>O convite ou a ligação em aberto em que o usuário é quem mostra (no máximo um).</summary>
    private Task<Compartilhamento?> MeuAsync(Guid usuarioId, CancellationToken ct) =>
        db.Compartilhamentos.FirstOrDefaultAsync(c => c.DonoId == usuarioId && c.Fim == null, ct);

    private async Task<Compartilhamento> AcharConviteAsync(Guid usuarioId, string codigo, CancellationToken ct)
    {
        var procurado = Compartilhamento.NormalizarCodigo(codigo);
        var convite = procurado.Length == Compartilhamento.CodigoTamanho
            ? await db.Compartilhamentos.FirstOrDefaultAsync(c => c.Codigo == procurado, ct)
            : null;
        // Inexistente, vencido e já usado têm a mesma resposta
        if (convite?.CodigoValido(Agora) != true) throw new RegraDeNegocioException("Código não encontrado. Confira as letras ou peça um novo.");
        if (convite.DonoId == usuarioId) throw new RegraDeNegocioException("Este código é seu. Quem digita é a outra pessoa.");
        if (await db.Compartilhamentos.AnyAsync(c => c.ConvidadoId == usuarioId && c.Fim == null, ct))
        {
            throw new RegraDeNegocioException("Você já vê os compartilhados de outra pessoa. Pare de ver antes de usar outro código.");
        }
        return convite;
    }

    private async Task<PessoaCompartilhandoDto?> PessoaAsync(Guid? pessoaId, Compartilhamento? ligacao, CancellationToken ct)
    {
        if (pessoaId is null || ligacao?.Inicio is null) return null;
        var nome = await db.Usuarios.AsNoTracking().Where(u => u.Id == pessoaId).Select(u => u.Nome).FirstAsync(ct);
        return new PessoaCompartilhandoDto(Compartilhamentos.PrimeiroNome(nome), ligacao.Inicio);
    }
}
