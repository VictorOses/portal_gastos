using ApiPortalGastos.Infra.Data.Contexto;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

/// <summary>
/// O deploy cria as tabelas pelo sql/001_inicial.sql. Se uma tabela ou coluna nova não estiver nele, o CI falha aqui, antes de
/// o código subir para um banco sem ela. Resolva gerando a migration e o script de novo.
/// </summary>
public class ScriptDoBancoTests
{
    [Fact]
    public void Toda_tabela_do_modelo_esta_no_script_do_deploy()
    {
        var script = LerScript();

        using var db = new Ambiente().NovoContexto();
        var faltando = db.Model.GetEntityTypes()
            .Select(t => t.GetTableName())
            .Where(tabela => tabela is not null && !script.Contains($"CREATE TABLE {tabela} ("))
            .Distinct()
            .ToList();

        Assert.True(faltando.Count == 0, $"Tabelas sem script de criação: {string.Join(", ", faltando)}. Gere a migration e o sql/001_inicial.sql.");
    }

    [Fact]
    public void Toda_coluna_do_modelo_esta_no_script_do_deploy()
    {
        var script = LerScript();

        using var db = new Ambiente().NovoContexto();
        var faltando = db.Model.GetEntityTypes()
            .SelectMany(t => t.GetProperties().Select(p => (Tabela: t.GetTableName()!, Coluna: p.GetColumnName())))
            .Where(c => !TemColuna(script, c.Tabela, c.Coluna))
            .Select(c => $"{c.Tabela}.{c.Coluna}")
            .ToList();

        Assert.True(faltando.Count == 0, $"Colunas fora do script: {string.Join(", ", faltando)}. Gere a migration e o sql/001_inicial.sql.");
    }

    /// <summary>Na criação da tabela ou acrescentada depois.</summary>
    private static bool TemColuna(string script, string tabela, string coluna)
    {
        if (script.Contains($"ALTER TABLE {tabela} ADD \"{coluna}\" ")) return true;
        var inicio = script.IndexOf($"CREATE TABLE {tabela} (", StringComparison.Ordinal);
        if (inicio < 0) return false;
        var fim = script.IndexOf(");", inicio, StringComparison.Ordinal);
        return script[inicio..fim].Contains($"\"{coluna}\" ");
    }

    private static string LerScript()
    {
        var pasta = new DirectoryInfo(AppContext.BaseDirectory);
        while (pasta is not null && !File.Exists(Path.Combine(pasta.FullName, "sql", "001_inicial.sql"))) pasta = pasta.Parent;
        Assert.NotNull(pasta);
        return File.ReadAllText(Path.Combine(pasta.FullName, "sql", "001_inicial.sql"));
    }
}
