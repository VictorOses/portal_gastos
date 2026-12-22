using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Seguranca;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace ApiPortalGastos.Controllers;

/// <summary>"Pergunte ao app": perguntas sobre gastos em linguagem comum. Só lê dados e não guarda a conversa.</summary>
[ApiController]
[Authorize]
[Route("api/perguntas")]
public class PerguntasController(PerguntaService perguntas) : ControllerBase
{
    /// <summary>Diz se o servidor tem a IA configurada; sem ela, o app esconde o recurso. Traz também quantas perguntas já foram feitas hoje.</summary>
    [HttpGet]
    public ActionResult<PerguntaDisponivelDto> Obter() => Ok(perguntas.Situacao());

    /// <summary>
    /// Interpreta a pergunta e devolve os filtros entendidos com o resultado da busca. Vão para a IA só a pergunta,
    /// a data de hoje e os nomes das tags; as contas são da API. Mande em "anterior" os filtros da resposta passada para continuar o assunto.
    /// </summary>
    [HttpPost]
    [EnableRateLimiting("perguntas")]
    public async Task<ActionResult<PerguntaRespostaDto>> Perguntar(PerguntaRequest request, CancellationToken ct) =>
        Ok(await perguntas.PerguntarAsync(User.ObterUsuarioId(), request, ct));
}
