using ApiPortalGastos.Application.Servicos;
using ApiPortalGastos.Domain;
using ApiPortalGastos.Domain.Entidades.Enum;
using ApiPortalGastos.Infra.Data.Contexto;
using ApiPortalGastos.Infra.Data.Demo;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Tests;

/// <summary>O modo demonstração precisa abrir com o que é preciso para testar as compras detectadas.</summary>
public class DadosDemoTests
{
    [Fact]
    public async Task Demonstracao_tem_compras_pendentes_e_grupos_no_mes_atual()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        await DadosDemo.PopularAsync(db, new HasherFalso());

        var usuario = await db.Usuarios.SingleAsync();
        var atual = Competencia.De(DateOnly.FromDateTime(DateTime.Today));
        var mes = await new MesService(db).ObterAsync(usuario.Id, atual, default);
        var compras = await db.ComprasDetectadas.ToListAsync();

        Assert.Equal(["Casa", "Uber", "iFood"], mes.Lancamentos.Where(l => l.Itens.Count > 0).Select(l => l.Descricao).Order(StringComparer.Ordinal));
        // O mês continua recebendo o que vem do anterior
        Assert.Contains(mes.Lancamentos, l => l.Descricao == "Notebook");
        Assert.Equal(6, compras.Count);
        Assert.All(compras, c => Assert.Equal((StatusCompraDetectada.Pendente, atual), (c.Status, Competencia.De(c.Data))));
    }
}
