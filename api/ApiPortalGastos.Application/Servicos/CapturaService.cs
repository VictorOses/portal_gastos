using System.Globalization;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas.Captura;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Avisos de compra enviados pelo atalho do iPhone e a revisão deles pelo usuário.</summary>
public class CapturaService(IAppDbContext db, PushService pushService)
{
    /// <summary>Quanto tempo as compras já tratadas continuam na lista (as pendentes ficam até serem tratadas).</summary>
    private static readonly TimeSpan TratadasVisiveisPor = TimeSpan.FromDays(7);

    /// <summary>
    /// Recebe o texto da notificação. A chave identifica o usuário; o texto bruto nunca é guardado.
    /// O atalho avisa a compra e só depois busca a localização: o segundo envio, igual ao primeiro, completa o local.
    /// </summary>
    public async Task<CapturaResultadoDto> ReceberAsync(string? chave, string? texto, string? local, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(chave)) throw new NaoAutorizadoException("Chave de captura inválida.");

        var hash = ChaveDeCaptura.CalcularHash(chave.Trim());
        var chaveSalva = await db.ChavesDeCaptura.FirstOrDefaultAsync(c => c.HashDaChave == hash && c.RevogadaEm == null, ct)
            ?? throw new NaoAutorizadoException("Chave de captura inválida ou revogada.");
        chaveSalva.RegistrarUso();

        var lida = LeitorDeNotificacaoBancaria.Ler(texto);
        if (lida is null)
        {
            await db.SaveChangesAsync(ct);
            return new CapturaResultadoDto(EstadoDaCaptura.Ignorada);
        }

        var compra = new CompraDetectada(chaveSalva.UsuarioId, lida.Loja, lida.Valor, lida.Data, lida.Hora, lida.FinalDoCartao, local, lida.NomeDoCartao);
        var usuarioId = chaveSalva.UsuarioId;
        if (await ExistenteAsync(compra, ct) is { } existente)
        {
            CompletarLocal(existente, compra);
            await db.SaveChangesAsync(ct);
            return new CapturaResultadoDto(EstadoDaCaptura.Duplicada);
        }

        db.ComprasDetectadas.Add(compra);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Dois avisos iguais chegaram juntos: o índice único segurou o segundo
            db.ComprasDetectadas.Remove(compra);
            if (await ExistenteAsync(compra, ct) is { } primeira)
            {
                CompletarLocal(primeira, compra);
                await db.SaveChangesAsync(ct);
            }
            return new CapturaResultadoDto(EstadoDaCaptura.Duplicada);
        }

        var (titulo, corpo) = MensagemDoAviso(lida);
        await pushService.EnviarAsync(usuarioId, titulo, corpo, ct);
        return new CapturaResultadoDto(EstadoDaCaptura.Registrada);
    }

    private Task<CompraDetectada?> ExistenteAsync(CompraDetectada compra, CancellationToken ct) =>
        db.ComprasDetectadas.FirstOrDefaultAsync(c => c.UsuarioId == compra.UsuarioId && c.ChaveDeDuplicidade == compra.ChaveDeDuplicidade, ct);

    private static void CompletarLocal(CompraDetectada existente, CompraDetectada repetida)
    {
        if (existente.Local is null) existente.DefinirLocal(repetida.Local);
    }

    /// <summary>Texto da notificação: o valor vem no título, para ler sem abrir.</summary>
    public static (string Titulo, string Corpo) MensagemDoAviso(CompraLida compra)
    {
        var ptBr = CultureInfo.GetCultureInfo("pt-BR");
        // Os bancos mandam a loja em maiúsculas
        var loja = compra.Loja == compra.Loja.ToUpper(ptBr) ? ptBr.TextInfo.ToTitleCase(compra.Loja.ToLower(ptBr)) : compra.Loja;
        return (
            string.Create(ptBr, $"✅ R$ {compra.Valor:N2} em {loja}"),
            string.Create(CultureInfo.InvariantCulture, $"{compra.Data:dd'/'MM} às {compra.Hora:HH':'mm} · toque para incluir"));
    }

    public async Task<IReadOnlyList<CompraDetectadaDto>> ListarAsync(Guid usuarioId, CancellationToken ct)
    {
        var limite = DateTime.UtcNow - TratadasVisiveisPor;
        var compras = await db.ComprasDetectadas.AsNoTracking()
            .Where(c => c.UsuarioId == usuarioId && (c.Status == StatusCompraDetectada.Pendente || c.CriadoEm >= limite))
            .ToListAsync(ct);
        return compras.OrderByDescending(c => c.Data).ThenByDescending(c => c.Hora).Select(CompraDetectadaDto.De).ToList();
    }

    public async Task<CompraDetectadaDto> DefinirStatusAsync(Guid usuarioId, Guid id, StatusCompraDetectada status, CancellationToken ct)
    {
        var compra = await ObterAsync(usuarioId, id, ct);

        switch (status)
        {
            case StatusCompraDetectada.Incluida: compra.Incluir(); break;
            case StatusCompraDetectada.Descartada: compra.Descartar(); break;
            default: compra.VoltarParaPendente(); break;
        }

        await db.SaveChangesAsync(ct);
        return CompraDetectadaDto.De(compra);
    }

    /// <summary>Apaga o local de um aviso pendente (ex.: compra online feita de casa) ou o devolve, no desfazer.</summary>
    public async Task<CompraDetectadaDto> DefinirLocalAsync(Guid usuarioId, Guid id, string? local, CancellationToken ct)
    {
        var compra = await ObterAsync(usuarioId, id, ct);
        compra.DefinirLocal(local);
        await db.SaveChangesAsync(ct);
        return CompraDetectadaDto.De(compra);
    }

    private async Task<CompraDetectada> ObterAsync(Guid usuarioId, Guid id, CancellationToken ct) =>
        await db.ComprasDetectadas.FirstOrDefaultAsync(c => c.Id == id && c.UsuarioId == usuarioId, ct)
        ?? throw new NaoEncontradoException("Compra não encontrada.");
}
