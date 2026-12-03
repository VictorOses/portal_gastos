using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Application.Financas.Faturas;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Conferência de fatura de cartão. Só lê: não grava lançamentos nem guarda o arquivo.</summary>
public class FaturaService(IAppDbContext db)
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

        var fatura = LeitorDeFatura.Ler(request.Conteudo);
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

        var conciliacao = ConciliadorDeFatura.Conciliar(analise.Compras, cartaoId, mes.Lancamentos, mesAnterior.Lancamentos);

        decimal Soma(SituacaoConciliacao situacao) => conciliacao.Linhas.Where(l => l.Situacao == situacao).Sum(l => l.Linha.Valor);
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
            conciliacao.Linhas.Select(CompraFaturaDto.De).ToList(),
            analise.Estornos.Select(EstornoFaturaDto.De).ToList(),
            conciliacao.Grupos,
            conciliacao.SoNoApp);
    }
}
