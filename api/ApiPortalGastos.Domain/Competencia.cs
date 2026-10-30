using System.Globalization;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain;

/// <summary>Mês de referência no formato "yyyy-MM" (ex.: "2026-10").</summary>
public static class Competencia
{
    public const string Formato = "yyyy-MM";
    public const int AnoMinimo = 2000;
    public const int AnoMaximo = 2100;

    public static string Validar(string competencia)
    {
        if (!DateOnly.TryParseExact($"{competencia}-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var data))
        {
            throw new RegraDeNegocioException($"Competência inválida: \"{competencia}\". Use o formato AAAA-MM.");
        }
        // Limita o intervalo: meses são resolvidos em cadeia a partir do primeiro mês salvo
        if (data.Year is < AnoMinimo or > AnoMaximo)
        {
            throw new RegraDeNegocioException($"A competência deve estar entre {AnoMinimo} e {AnoMaximo}.");
        }
        return competencia;
    }

    public static DateOnly PrimeiroDia(string competencia) =>
        DateOnly.ParseExact($"{Validar(competencia)}-01", "yyyy-MM-dd", CultureInfo.InvariantCulture);

    public static DateOnly UltimoDia(string competencia) => PrimeiroDia(competencia).AddMonths(1).AddDays(-1);

    public static string De(DateOnly data) => data.ToString(Formato, CultureInfo.InvariantCulture);

    /// <summary>"2026-01" + (-1) = "2025-12"</summary>
    public static string Deslocar(string competencia, int meses) => De(PrimeiroDia(competencia).AddMonths(meses));

    public static bool Contem(string competencia, DateOnly data) => De(data) == competencia;

    /// <summary>Mesmo dia do mês em outra competência, limitado ao último dia (31/out → 30/nov).</summary>
    public static DateOnly MesmoDiaEm(DateOnly data, string competencia)
    {
        var ultimo = UltimoDia(competencia);
        return new DateOnly(ultimo.Year, ultimo.Month, Math.Min(data.Day, ultimo.Day));
    }
}
