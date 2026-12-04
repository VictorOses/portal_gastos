using ApiPortalGastos.Infra.Data.Contexto;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

/// <summary>
/// O deploy cria as tabelas pelo sql/001_inicial.sql. Se uma tabela nova não estiver nele, o CI falha aqui, antes de
/// o código subir para um banco sem a tabela. Resolva gerando a migration e o script de novo.
/// </summary>
public class ScriptDoBancoTests
{
    [Fact]
    public void Toda_tabela_do_modelo_esta_no_script_do_deploy()
    {
        var pasta = new DirectoryInfo(AppContext.BaseDirectory);
        while (pasta is not null && !File.Exists(Path.Combine(pasta.FullName, "sql", "001_inicial.sql"))) pasta = pasta.Parent;
        Assert.NotNull(pasta);
        var script = File.ReadAllText(Path.Combine(pasta.FullName, "sql", "001_inicial.sql"));

        using var db = new Ambiente().NovoContexto();
        var faltando = db.Model.GetEntityTypes()
            .Select(t => t.GetTableName())
            .Where(tabela => tabela is not null && !script.Contains($"CREATE TABLE {tabela} ("))
            .Distinct()
            .ToList();

        Assert.True(faltando.Count == 0, $"Tabelas sem script de criação: {string.Join(", ", faltando)}. Gere a migration e o sql/001_inicial.sql.");
    }
}
