namespace ApiPortalGastos.Application.Abstracoes;

/// <summary>
/// Acesso ao Gemini (<c>Gemini:Chave</c> e, opcionais, <c>Gemini:Modelo</c> e <c>Gemini:LimiteDiario</c>), usado só para interpretar o "Pergunte ao app".
/// A chave nunca vai para o repositório nem para o front. Sem ela, o recurso fica escondido.
/// </summary>
public sealed class GeminiConfig(string? chave, string? modelo = null, int? limiteDiario = null)
{
    private const string ModeloPadrao = "gemini-3.5-flash-lite";
    /// <summary>Cota gratuita do modelo padrão em dez/2026 (https://aistudio.google.com/rate-limit)</summary>
    private const int LimiteDiarioPadrao = 500;

    public string? Chave { get; } = string.IsNullOrWhiteSpace(chave) ? null : chave.Trim();
    public string Modelo { get; } = string.IsNullOrWhiteSpace(modelo) ? ModeloPadrao : modelo.Trim();
    /// <summary>Perguntas por dia, somando todas as contas</summary>
    public int LimiteDiario { get; } = limiteDiario is > 0 ? limiteDiario.Value : LimiteDiarioPadrao;
}
