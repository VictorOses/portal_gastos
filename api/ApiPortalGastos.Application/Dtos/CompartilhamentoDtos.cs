using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Application.Financas;

namespace ApiPortalGastos.Application.Dtos;

public sealed record CodigoDeCompartilhamentoRequest(
    [Required(ErrorMessage = "Informe o código.")]
    [StringLength(20, ErrorMessage = "O código tem 8 letras e números.")] string Codigo);

public sealed record ConviteDto(string Codigo, DateTime ExpiraEm);

/// <param name="Desde">Primeira competência em que os gastos aparecem.</param>
public sealed record PessoaCompartilhandoDto(string Nome, string Desde);

/// <param name="Convite">Código gerado e ainda não usado.</param>
/// <param name="MostrandoPara">Quem vê os compartilhados do usuário.</param>
/// <param name="Vendo">De quem o usuário vê os compartilhados.</param>
public sealed record CompartilhamentoDto(ConviteDto? Convite, PessoaCompartilhandoDto? MostrandoPara, PessoaCompartilhandoDto? Vendo);

public sealed record GastoParecidoDto(string Descricao, decimal Valor);

/// <summary>O que a pessoa vai passar a ver, para decidir antes de aceitar.</summary>
/// <param name="Parecidos">Gastos dela com o mesmo nome de algum compartilhado: podem contar em dobro.</param>
public sealed record PreviaDoCompartilhamentoDto(
    string Nome, string Competencia, decimal MeuPercentual, decimal Total, decimal MinhaParte, IReadOnlyList<GastoParecidoDto> Parecidos);

/// <summary>Compartilhados de quem divide com o usuário, no mês. Sem cartão, tag e local.</summary>
public sealed record RecebidoDto(string DeQuem, decimal MeuPercentual, decimal Total, decimal MinhaParte, IReadOnlyList<LancamentoRecebidoDto> Lancamentos)
{
    public static RecebidoDto De(RecebidoResolvido r) =>
        new(r.DeQuem, r.MeuPercentual, r.Total, r.MinhaParte, r.Lancamentos.OrderByDescending(l => l.Data).Select(LancamentoRecebidoDto.De).ToList());
}

public sealed record ItemRecebidoDto(Guid Id, string Descricao, decimal Valor, DateOnly Data);

public sealed record LancamentoRecebidoDto(
    Guid Id, string Descricao, decimal Valor, DateOnly Data, int? ParcelaAtual, int? TotalParcelas, bool Recorrente, IReadOnlyList<ItemRecebidoDto> Itens)
{
    public static LancamentoRecebidoDto De(LancamentoResolvido l) =>
        new(l.Id, l.Descricao, l.Valor, l.Data, l.ParcelaAtual, l.TotalParcelas, l.Recorrente,
            l.Itens.Select(i => new ItemRecebidoDto(i.Id, i.Descricao, i.Valor, i.Data)).ToList());
}
