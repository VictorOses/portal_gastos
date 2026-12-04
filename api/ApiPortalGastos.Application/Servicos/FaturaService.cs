using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Conferência de fatura de cartão. Só lê: não grava lançamentos nem guarda o arquivo.</summary>
public class FaturaService(IAppDbContext db, IExtratorDePdf extrator)
{
    public async Task<AnaliseFaturaDto> AnalisarAsync(Guid usuarioId, AnalisarFaturaRequest request, CancellationToken ct)
    {
        var competencia = Competencia.Validar(request.Competencia);
        var cartaoId = request.CartaoId ?? throw new RegraDeNegocioException("Escolha o cartão da fatura.");
        // Cartão excluído também vale: dá para conferir uma fatura antiga
        if (!await db.Cartoes.AnyAsync(c => c.Id == cartaoId && c.UsuarioId == usuarioId, ct))
        {
            throw new NaoEncontradoException("Cartão não encontrado.");
        }

        var fatura = Ler(request, competencia);
        var analise = AnalisadorDeFatura.Analisar(fatura.Linhas);

        var meses = await db.Meses.AsNoTracking()
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .Where(m => m.UsuarioId == usuarioId)
            .ToListAsync(ct);
        var ocultas = await db.CategoriasOcultas.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);

        // O resolvedor inclui parcelas e recorrentes de meses que ainda não foram salvos
        var resolvedor = new ResolvedorDeMeses(meses, ocultas);
        var mes = resolvedor.Resolver(competencia);
        var mesAnterior = resolvedor.Resolver(Competencia.Deslocar(competencia, -1));

        var vinculos = await VinculosAsync(usuarioId, request, ct);
        ApelidoDto? VinculoDe(LinhaFatura linha) => vinculos.GetValueOrDefault(ApelidoDeLoja.GerarChave(linha.Descricao));

        // O ignorado não disputa lançamentos; o vinculado é comparado pelo nome usado no app (o valor continua valendo)
        var paraConferir = analise.Compras.Where(l => VinculoDe(l) is not { Ignorar: true }).ToList();
        var vinculadas = paraConferir.Where(l => VinculoDe(l)?.NomeNoApp is not null).Select(l => l.Numero).ToHashSet();
        var traduzidas = paraConferir.Select(l => VinculoDe(l)?.NomeNoApp is { } nome ? l with { Descricao = nome } : l).ToList();
        var conciliacao = ConciliadorDeFatura.Conciliar(traduzidas, cartaoId, mes.Lancamentos, mesAnterior.Lancamentos, vinculadas);

        // Devolve as compras com a descrição original, na ordem da fatura
        var conferidas = conciliacao.Linhas.ToDictionary(c => c.Linha.Numero);
        var linhas = analise.Compras.Select(l => conferidas.TryGetValue(l.Numero, out var c)
            ? c with { Linha = l }
            : new LinhaConciliada(l, SituacaoConciliacao.Pendente)).ToList();

        decimal Soma(SituacaoConciliacao situacao) => linhas
            .Where(l => l.Situacao == situacao && VinculoDe(l.Linha) is not { Ignorar: true })
            .Sum(l => l.Linha.Valor);
        var pendente = Soma(SituacaoConciliacao.Pendente);
        var faltaNosGrupos = conciliacao.Grupos.Sum(g => Math.Max(g.Diferenca, 0));

        var resumo = new ResumoFaturaDto(
            analise.TotalCompras,
            analise.TotalEstornos,
            analise.TotalLiquido,
            Encontrado: Soma(SituacaoConciliacao.Encontrada),
            Possivel: Soma(SituacaoConciliacao.Possivel),
            Pendente: pendente,
            FaltaNosGrupos: faltaNosGrupos,
            PagamentosIgnorados: analise.Pagamentos.Count,
            SaldoDoMes: mes.Totais.Saldo,
            SaldoComPendentes: mes.Totais.Saldo - pendente - faltaNosGrupos,
            request.TotalInformado,
            Diferenca: analise.TotalLiquido - request.TotalInformado);

        return new AnaliseFaturaDto(
            fatura.Banco,
            cartaoId,
            competencia,
            resumo,
            linhas.Select(c => CompraFaturaDto.De(c, VinculoDe(c.Linha))).ToList(),
            analise.Estornos.Select(EstornoFaturaDto.De).ToList(),
            conciliacao.Grupos,
            conciliacao.SoNoApp,
            fatura.LeituraGenerica);
    }

    /// <summary>Vínculos salvos mais os desta conferência (que têm preferência), pela chave da descrição.</summary>
    private async Task<Dictionary<string, ApelidoDto>> VinculosAsync(Guid usuarioId, AnalisarFaturaRequest request, CancellationToken ct)
    {
        var salvos = await db.ApelidosDeLoja.AsNoTracking().Where(a => a.UsuarioId == usuarioId).ToListAsync(ct);
        var vinculos = salvos.ToDictionary(a => a.Chave, ApelidoDto.De);
        foreach (var temporario in request.VinculosDaConferencia ?? [])
        {
            vinculos[ApelidoDeLoja.GerarChave(temporario.Descricao)] =
                new ApelidoDto(null, temporario.Descricao, temporario.NomeNoApp.Trim(), null, null, false);
        }
        return vinculos;
    }

    private FaturaLida Ler(AnalisarFaturaRequest request, string competencia)
    {
        if (!string.IsNullOrWhiteSpace(request.Pdf))
        {
            byte[] bytes;
            try
            {
                bytes = Convert.FromBase64String(request.Pdf);
            }
            catch (FormatException)
            {
                throw new RegraDeNegocioException("O PDF não chegou completo. Envie o arquivo de novo.");
            }
            return LeitorDeFatura.LerPdf(extrator.Extrair(bytes), competencia, request.TotalInformado);
        }
        if (string.IsNullOrWhiteSpace(request.Conteudo)) throw new RegraDeNegocioException("Envie o arquivo da fatura.");
        return LeitorDeFatura.Ler(request.Conteudo);
    }
}
