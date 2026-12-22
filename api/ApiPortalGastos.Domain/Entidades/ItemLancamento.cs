using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

/// <summary>Item de um lançamento agrupado (ex.: cada corrida dentro do lançamento "Uber").</summary>
public class ItemLancamento : EntityBase
{
    // EF Core
    private ItemLancamento() { }

    internal ItemLancamento(Guid lancamentoId, string competencia, DadosItem dados)
        : base(dados.Id)
    {
        var descricao = (dados.Descricao ?? string.Empty).Trim();
        if (descricao.Length == 0) throw new RegraDeNegocioException("Informe a descrição de cada item do grupo.");
        if (descricao.Length > Lancamento.DescricaoTamanhoMaximo)
        {
            throw new RegraDeNegocioException($"A descrição de cada item deve ter até {Lancamento.DescricaoTamanhoMaximo} caracteres.");
        }
        if (dados.Valor <= 0) throw new RegraDeNegocioException($"O item \"{descricao}\" precisa ter valor maior que zero.");
        if (!Competencia.Contem(competencia, dados.Data))
        {
            throw new RegraDeNegocioException($"A data do item \"{descricao}\" precisa estar dentro do mês selecionado.");
        }

        LancamentoId = lancamentoId;
        Descricao = descricao;
        Valor = dados.Valor;
        Data = dados.Data;
        TagId = dados.TagId;
        CartaoId = dados.CartaoId;
    }

    public Guid LancamentoId { get; private set; }
    public string Descricao { get; private set; } = null!;
    public decimal Valor { get; private set; }
    public DateOnly Data { get; private set; }
    /// <summary>Tag própria do item (vazio = vale a tag do grupo).</summary>
    public Guid? TagId { get; private set; }
    /// <summary>Cartão próprio do item (vazio = vale o cartão do grupo, se houver).</summary>
    public Guid? CartaoId { get; private set; }
}

/// <param name="Id">Informado ao materializar um mês derivado, para manter os IDs que o front já recebeu.</param>
/// <param name="TagId">Tag própria do item (vazio = vale a tag do grupo).</param>
/// <param name="CartaoId">Cartão próprio do item (vazio = vale o cartão do grupo).</param>
public sealed record DadosItem(string Descricao, decimal Valor, DateOnly Data, Guid? Id = null, Guid? TagId = null, Guid? CartaoId = null);
