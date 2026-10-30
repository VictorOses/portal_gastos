using ApiPortalGastos.Application.Abstracoes;

namespace ApiPortalGastos.Infra.Data.Seguranca;

public class HasherDeSenhaBCrypt : IHasherDeSenha
{
    private const int Custo = 11;

    public string Gerar(string senha) => BCrypt.Net.BCrypt.HashPassword(senha, Custo);

    public bool Verificar(string senha, string hash) => BCrypt.Net.BCrypt.Verify(senha, hash);
}
