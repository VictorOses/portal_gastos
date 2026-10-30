using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Domain.Entidades;

public class Cartao : EntityBase
{
    public const int NomeTamanhoMaximo = 60;

    // EF Core
    private Cartao() { }

    public Cartao(Guid usuarioId, string nome, decimal limite, int diaFechamento)
    {
        UsuarioId = usuarioId;
        Ativo = true;
        Atualizar(nome, limite, diaFechamento);
    }

    public Guid UsuarioId { get; private set; }
    public string Nome { get; private set; } = null!;
    public decimal Limite { get; private set; }
    /// <summary>Informativo: ainda não define em qual fatura a compra cai.</summary>
    public int DiaFechamento { get; private set; }
    /// <summary>Cartão excluído vira inativo, para os lançamentos antigos continuarem apontando para ele.</summary>
    public bool Ativo { get; private set; }

    public void Atualizar(string nome, decimal limite, int diaFechamento)
    {
        var nomeLimpo = (nome ?? string.Empty).Trim();
        if (nomeLimpo.Length == 0) throw new RegraDeNegocioException("Informe o nome do cartão.");
        if (nomeLimpo.Length > NomeTamanhoMaximo) throw new RegraDeNegocioException($"O nome do cartão deve ter até {NomeTamanhoMaximo} caracteres.");
        if (limite < 0) throw new RegraDeNegocioException("O limite não pode ser negativo.");
        if (diaFechamento is < 1 or > 31) throw new RegraDeNegocioException("O dia de fechamento deve estar entre 1 e 31.");

        Nome = nomeLimpo;
        Limite = limite;
        DiaFechamento = diaFechamento;
    }

    public void Ativar() => Ativo = true;

    public void Inativar() => Ativo = false;
}
