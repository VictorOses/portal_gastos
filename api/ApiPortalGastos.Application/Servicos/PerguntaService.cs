using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// "Pergunte ao app": a IA só transforma a pergunta em filtros; quem procura e soma é a <see cref="BuscaService"/>.
/// Nada da pergunta é gravado. A continuação da conversa é resolvida aqui, sem mandar a pergunta anterior para a IA.
/// </summary>
public class PerguntaService(IAppDbContext db, BuscaService busca, IInterpretadorDePergunta interpretador, MedidorDePerguntas medidor)
{
    public PerguntaDisponivelDto Situacao() => new(interpretador.Disponivel, medidor.Uso());

    public async Task<PerguntaRespostaDto> PerguntarAsync(Guid usuarioId, PerguntaRequest request, CancellationToken ct)
    {
        var pergunta = request.Pergunta.Trim();
        if (pergunta.Length == 0) throw new RegraDeNegocioException("Escreva a sua pergunta.");

        // Horário de Brasília: à noite o servidor (UTC) já está no dia seguinte
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3));
        var tags = await db.Tags.AsNoTracking().Where(t => t.UsuarioId == usuarioId && t.Ativa)
            .OrderBy(t => t.Nome).Select(t => t.Nome).ToListAsync(ct);

        if (!medidor.TentarUsar()) throw new ServicoIndisponivelException("As perguntas de hoje acabaram. Elas voltam de madrugada; até lá, use a busca da lupa.");
        var leitura = await interpretador.LerAsync(pergunta, hoje, tags, ct);
        if (!leitura.Entendida) return new PerguntaRespostaDto(false);
        // "E com mercado?" sempre continua a conversa, mesmo que a IA não marque
        if (pergunta.StartsWith("e ", StringComparison.OrdinalIgnoreCase)) leitura = leitura with { Continuacao = true };

        // O nome do cartão é reconhecido aqui, para não mandar a lista de cartões para a IA
        Guid? cartaoId = null;
        if (leitura.Cartao.Length > 0)
        {
            var cartoes = await db.Cartoes.AsNoTracking().Where(c => c.UsuarioId == usuarioId).ToListAsync(ct);
            cartaoId = AcharCartao(cartoes, leitura.Cartao)?.Id;
            // Não é um cartão da pessoa: procura a palavra nos lançamentos
            if (cartaoId is null) leitura = leitura with { Termo = $"{leitura.Termo} {leitura.Cartao}".Trim() };
        }

        var filtros = Juntar(leitura, cartaoId, request.Anterior, hoje);
        var resultado = await busca.FiltrarAsync(usuarioId, filtros.Termo, filtros.De, filtros.Ate, filtros.Categoria, filtros.CartaoId, ct);
        return new PerguntaRespostaDto(true, filtros, resultado);
    }

    private static Cartao? AcharCartao(List<Cartao> cartoes, string nome)
    {
        var procurado = BuscaService.Normalizar(nome);
        return cartoes
            .Select(c => (Cartao: c, Nome: BuscaService.Normalizar(c.Nome)))
            .Where(c => c.Nome.Contains(procurado) || procurado.Contains(c.Nome))
            .OrderByDescending(c => c.Nome == procurado)
            .ThenByDescending(c => c.Cartao.Ativo)
            .Select(c => c.Cartao)
            .FirstOrDefault();
    }

    /// <summary>Completa o que a pergunta não disse: com a anterior, quando é continuação, ou com o ano atual.</summary>
    public static FiltrosDaPerguntaDto Juntar(LeituraDaPergunta leitura, Guid? cartaoId, FiltrosDaPerguntaDto? anterior, DateOnly hoje)
    {
        if (!leitura.Continuacao) anterior = null;
        if (anterior is not null) (Competencia.Validar(anterior.De), Competencia.Validar(anterior.Ate)).ToString();
        var atual = Competencia.De(hoje);
        var (de, ate) = (leitura.De, leitura.Ate);
        var disseOPeriodo = de is not null && ate is not null;
        if (disseOPeriodo)
        {
            if (string.CompareOrdinal(de, ate) > 0) (de, ate) = (ate, de);
            // "E só no 2º semestre?" depois de uma pergunta sobre 2025 é o 2º semestre de 2025
            if (anterior is not null && !leitura.AnoDefinido)
            {
                var meses = (Ano(anterior.Ate) - Ano(ate!)) * 12;
                var noMesmoAno = Competencia.Deslocar(de!, meses);
                // Em janeiro, "E em novembro?" continua sendo o que já passou
                if (string.CompareOrdinal(noMesmoAno, atual) <= 0) (de, ate) = (noMesmoAno, Competencia.Deslocar(ate!, meses));
            }
        }
        else (de, ate) = anterior is not null ? (anterior.De, anterior.Ate) : ($"{hoje.Year}-01", atual);

        var modo = leitura.Modo ?? ModoDaPergunta.Total;
        if (leitura.Modo is null && anterior is not null)
        {
            // Continua no mesmo tipo de resposta, a não ser que o novo período já não sirva para ela
            var cabeNoPeriodo = de != ate && !(anterior.Modo == ModoDaPergunta.Semestres && disseOPeriodo);
            if (cabeNoPeriodo) modo = anterior.Modo;
        }
        if (modo == ModoDaPergunta.Semestres) (de, ate) = ($"{ate![..4]}-01", $"{ate[..4]}-12");

        var mesmoAssunto = anterior is not null && leitura.Termo.Length == 0 && leitura.Categoria is null && cartaoId is null;
        var termo = mesmoAssunto ? anterior!.Termo : leitura.Termo;
        return new FiltrosDaPerguntaDto(
            modo,
            de!,
            ate!,
            termo.Length > BuscaService.TermoMaximo ? termo[..BuscaService.TermoMaximo].Trim() : termo,
            mesmoAssunto ? anterior!.Categoria : leitura.Categoria,
            mesmoAssunto ? anterior!.CartaoId : cartaoId,
            Continuacao: anterior is not null && (mesmoAssunto || !disseOPeriodo),
            PeriodoPadrao: anterior is null && !disseOPeriodo);
    }

    private static int Ano(string competencia) => int.Parse(competencia.AsSpan(0, 4));
}
