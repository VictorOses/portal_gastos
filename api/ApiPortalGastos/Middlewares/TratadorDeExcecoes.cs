using ApiPortalGastos.Domain.Excecoes;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Middlewares;

/// <summary>Converte exceções em ProblemDetails com mensagem em português no campo "detail".</summary>
public class TratadorDeExcecoes(ILogger<TratadorDeExcecoes> logger, IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, titulo, detalhe) = exception switch
        {
            RegraDeNegocioException e => (StatusCodes.Status400BadRequest, "Dados inválidos", e.Message),
            NaoAutorizadoException e => (StatusCodes.Status401Unauthorized, "Não autorizado", e.Message),
            AcessoNegadoException e => (StatusCodes.Status403Forbidden, "Acesso negado", e.Message),
            NaoEncontradoException e => (StatusCodes.Status404NotFound, "Não encontrado", e.Message),
            ConflitoException e => (StatusCodes.Status409Conflict, "Conflito", e.Message),
            DbUpdateException => (StatusCodes.Status409Conflict, "Conflito",
                "Os dados foram alterados ao mesmo tempo por outra operação. Tente novamente."),
            ServicoIndisponivelException e => (StatusCodes.Status503ServiceUnavailable, "Serviço indisponível", e.Message),
            _ => (StatusCodes.Status500InternalServerError, "Erro interno",
                "Ocorreu um erro inesperado. Tente novamente em instantes."),
        };

        // Serviço externo fora do ar é esperado, e quem chamou já registrou o motivo
        if (status >= 500 && exception is not ServicoIndisponivelException) logger.LogError(exception, "Erro não tratado");
        else if (exception is DbUpdateException) logger.LogWarning(exception, "Conflito ao salvar");

        context.Response.StatusCode = status;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            Exception = exception,
            ProblemDetails = new ProblemDetails { Status = status, Title = titulo, Detail = detalhe },
        });
    }
}
