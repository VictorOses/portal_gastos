using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Application.Financas;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="PercentualCompartilhado">Sua parte (0–100%) nos gastos compartilhados.</param>
/// <param name="SaldoAnteriorInformado">Quanto sobrou na conta no mês anterior; substitui o cálculo automático.</param>
/// <param name="Nota">Anotação livre do mês. Omitido = não altera; vazio ("") apaga a anotação.</param>
public sealed record AtualizarMesRequest(
    [Range(0, 9_999_999_999, ErrorMessage = "Informe um salário válido.")] decimal? Salario,
    [Range(0, 9_999_999_999, ErrorMessage = "Informe uma reserva válida.")] decimal? ReservaDesejada,
    [Range(0, 100, ErrorMessage = "A sua parte nos gastos compartilhados deve estar entre 0% e 100%.")] decimal? PercentualCompartilhado = null,
    decimal? SaldoAnteriorInformado = null,
    string? Nota = null);

/// <param name="TagId">Tag própria do item (vazio = vale a tag do grupo).</param>
/// <param name="CartaoId">Cartão próprio do item (vazio = vale o cartão do grupo).</param>
public sealed record ItemLancamentoRequest(string Descricao, decimal Valor, DateOnly Data, Guid? TagId = null, Guid? CartaoId = null);

/// <param name="Itens">Preenchido = lançamento agrupado; o Valor é ignorado e vira a soma dos itens.</param>
/// <param name="Recorrente">Só para gastos fixos ou compartilhados: copiar para os próximos meses.</param>
/// <param name="Local">Onde a compra foi feita, uma informação por linha (vem da compra detectada).</param>
public sealed record NovoLancamentoRequest(
    [Required(ErrorMessage = "Informe a categoria.")] CategoriaLancamento? Categoria,
    [Required(ErrorMessage = "Informe uma descrição.")] string Descricao,
    decimal Valor,
    DateOnly Data,
    Guid? CartaoId,
    int? ParcelaAtual,
    int? TotalParcelas,
    IReadOnlyList<ItemLancamentoRequest>? Itens = null,
    bool Recorrente = false,
    Guid? TagId = null,
    string? Local = null);

/// <param name="Itens">Preenchido = lançamento agrupado; o Valor é ignorado e vira a soma dos itens.</param>
/// <param name="Recorrente">Só para gastos fixos ou compartilhados: copiar para os próximos meses.</param>
/// <param name="Categoria">Nova categoria (vazia = continua na mesma); valem as regras dela.</param>
/// <param name="Local">Omitido = não altera; vazio ("") apaga o local.</param>
public sealed record AtualizarLancamentoRequest(
    [Required(ErrorMessage = "Informe uma descrição.")] string Descricao,
    decimal Valor,
    DateOnly Data,
    Guid? CartaoId,
    int? ParcelaAtual,
    int? TotalParcelas,
    IReadOnlyList<ItemLancamentoRequest>? Itens = null,
    bool Recorrente = false,
    Guid? TagId = null,
    CategoriaLancamento? Categoria = null,
    string? Local = null);

/// <param name="CartaoId">Cartão próprio do item (vazio = vale o cartão do grupo).</param>
public sealed record ItemLancamentoDto(Guid Id, string Descricao, decimal Valor, DateOnly Data, Guid? TagId, Guid? CartaoId)
{
    public static ItemLancamentoDto De(ItemResolvido i) => new(i.Id, i.Descricao, i.Valor, i.Data, i.TagId, i.CartaoId);
}

/// <param name="Itens">Vazio = lançamento simples; preenchido = agrupado (Valor é a soma).</param>
public sealed record LancamentoDto(
    Guid Id,
    CategoriaLancamento Categoria,
    string Descricao,
    decimal Valor,
    DateOnly Data,
    Guid? CartaoId,
    int? ParcelaAtual,
    int? TotalParcelas,
    IReadOnlyList<ItemLancamentoDto> Itens,
    bool Recorrente,
    Guid? TagId,
    string? Local)
{
    public static LancamentoDto De(LancamentoResolvido l) =>
        new(l.Id, l.Categoria, l.Descricao, l.Valor, l.Data, l.CartaoId, l.ParcelaAtual, l.TotalParcelas,
            l.Itens.Select(ItemLancamentoDto.De).ToList(), l.Recorrente, l.TagId, l.Local);
}

/// <param name="Salvo">false = mês ainda não editado, derivado do anterior.</param>
/// <param name="UsoCartoes">Total do mês lançado em cada cartão ativo (id do cartão → valor).</param>
/// <param name="CategoriasOcultas">Categorias escondidas neste mês (os lançamentos vêm na lista, mas não contam nos totais).</param>
/// <param name="SaldoAnteriorInformado">true = o saldo anterior foi digitado pelo usuário, não calculado automaticamente.</param>
/// <param name="Nota">Anotação livre do mês (lembrete); null = sem anotação. Não entra em nenhum cálculo.</param>
/// <param name="CompartilhadoCom">Quem vê os compartilhados do usuário neste mês; null = ninguém.</param>
/// <param name="Recebido">Compartilhados de quem divide com o usuário; a parte dele já está em Totais.Gastos. null = nenhum.</param>
public sealed record MesDto(
    string Competencia,
    bool Salvo,
    decimal Salario,
    decimal ReservaDesejada,
    decimal PercentualCompartilhado,
    decimal SaldoAnterior,
    bool SaldoAnteriorInformado,
    Totais Totais,
    IReadOnlyList<LancamentoDto> Lancamentos,
    IReadOnlyDictionary<Guid, decimal> UsoCartoes,
    IReadOnlyList<CategoriaLancamento> CategoriasOcultas,
    string? Nota,
    string? CompartilhadoCom = null,
    RecebidoDto? Recebido = null);

public sealed record HistoricoItemDto(string Competencia, decimal Entradas, decimal Gastos, decimal SaldoFinal);
