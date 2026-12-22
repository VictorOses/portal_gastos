using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Conta as perguntas enviadas à IA no dia, somando todas as contas, para não passar da cota gratuita.
/// Fica só na memória: reiniciar a API zera a contagem, e aí quem barra o excesso é o próprio Google (429).
/// </summary>
public sealed class MedidorDePerguntas(GeminiConfig config, TimeProvider relogio)
{
    // A cota do Google vira à meia-noite da Califórnia
    private static readonly TimeZoneInfo Fuso =
        TimeZoneInfo.TryFindSystemTimeZoneById("America/Los_Angeles", out var fuso) ? fuso
            : TimeZoneInfo.CreateCustomTimeZone("PST", TimeSpan.FromHours(-8), null, null);

    private readonly object _trava = new();
    private DateOnly _dia;
    private int _usadas;

    public UsoDePerguntasDto Uso()
    {
        lock (_trava)
        {
            VirarODia();
            return new UsoDePerguntasDto(_usadas, config.LimiteDiario);
        }
    }

    /// <summary>Reserva uma pergunta; false = a cota do dia acabou.</summary>
    public bool TentarUsar()
    {
        lock (_trava)
        {
            VirarODia();
            if (_usadas >= config.LimiteDiario) return false;
            _usadas++;
            return true;
        }
    }

    private void VirarODia()
    {
        var hoje = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(relogio.GetUtcNow(), Fuso).DateTime);
        if (hoje == _dia) return;
        (_dia, _usadas) = (hoje, 0);
    }
}
