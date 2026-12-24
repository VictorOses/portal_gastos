using System.Security.Cryptography;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>
/// Tela Usuários: listar, criar, redefinir senha e excluir contas. Todas as operações exigem administrador,
/// conferido aqui no servidor (esconder o menu no front não protege nada).
/// </summary>
public class UsuarioAdminService(IAppDbContext db, IHasherDeSenha hasher, AdministradoresConfig administradores, AuthService auth)
{
    // Sem caracteres que se confundem (0/O, 1/l/I)
    private const string AlfabetoDeSenha = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private const int TamanhoDaSenhaTemporaria = 12;

    public async Task<bool> EhAdministradorAsync(Guid usuarioId, CancellationToken ct)
    {
        var usuario = await db.Usuarios.AsNoTracking().FirstOrDefaultAsync(u => u.Id == usuarioId, ct);
        return usuario is not null && administradores.EhAdministrador(usuario.Email, usuario.Administrador);
    }

    public async Task<IReadOnlyList<UsuarioAdminDto>> ListarAsync(Guid adminId, CancellationToken ct)
    {
        await ExigirAdministradorAsync(adminId, ct);
        var usuarios = await db.Usuarios.AsNoTracking().OrderBy(u => u.Nome).ThenBy(u => u.Email).ToListAsync(ct);
        return usuarios.Select(u => UsuarioAdminDto.De(u, administradores.EhAdministrador(u.Email, u.Administrador))).ToList();
    }

    public async Task<UsuarioAdminDto> CriarAsync(Guid adminId, RegistrarRequest request, CancellationToken ct)
    {
        await ExigirAdministradorAsync(adminId, ct);
        var criado = (await auth.RegistrarAsync(request, ct)).Usuario;
        var usuario = await db.Usuarios.AsNoTracking().FirstAsync(u => u.Id == criado.Id, ct);
        return UsuarioAdminDto.De(usuario, administradores.EhAdministrador(usuario.Email, usuario.Administrador));
    }

    /// <summary>
    /// Gera uma senha aleatória e devolve o texto uma única vez; só o hash é gravado. Também remove as chaves de acesso: quem
    /// tinha entrado indevidamente na conta não pode continuar entrando com a própria biometria.
    /// </summary>
    public async Task<SenhaTemporariaDto> RedefinirSenhaAsync(Guid adminId, Guid usuarioId, CancellationToken ct)
    {
        await ExigirAdministradorAsync(adminId, ct);
        var usuario = await db.Usuarios.FirstOrDefaultAsync(u => u.Id == usuarioId, ct)
            ?? throw new NaoEncontradoException("Usuário não encontrado.");

        var senha = GerarSenhaTemporaria();
        usuario.DefinirSenhaHash(hasher.Gerar(senha));
        db.ChavesDeAcesso.RemoveRange(await db.ChavesDeAcesso.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        return new SenhaTemporariaDto(senha);
    }

    /// <summary>Exclusão definitiva: apaga a conta e todos os dados dela. Não há como desfazer.</summary>
    public async Task ExcluirAsync(Guid adminId, Guid usuarioId, CancellationToken ct)
    {
        await ExigirAdministradorAsync(adminId, ct);
        if (usuarioId == adminId)
        {
            throw new RegraDeNegocioException("Você não pode excluir a sua própria conta.");
        }

        var usuario = await db.Usuarios.FirstOrDefaultAsync(u => u.Id == usuarioId, ct)
            ?? throw new NaoEncontradoException("Usuário não encontrado.");
        if (administradores.EhAdministrador(usuario.Email, usuario.Administrador))
        {
            throw new RegraDeNegocioException("Administradores não podem ser excluídos por aqui.");
        }

        // Tudo é carregado e removido explicitamente: lançamentos referenciam cartões e tags com Restrict,
        // e o EF apaga na ordem certa (lançamentos antes de cartões/tags) quando tudo está rastreado.
        var meses = await db.Meses.Where(m => m.UsuarioId == usuarioId)
            .Include(m => m.Lancamentos).ThenInclude(l => l.Itens)
            .ToListAsync(ct);
        db.Meses.RemoveRange(meses);
        db.IdentificacoesDeCartao.RemoveRange(await db.IdentificacoesDeCartao.Where(i => i.UsuarioId == usuarioId).ToListAsync(ct));
        db.Cartoes.RemoveRange(await db.Cartoes.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        db.ApelidosDeLoja.RemoveRange(await db.ApelidosDeLoja.Where(a => a.UsuarioId == usuarioId).ToListAsync(ct));
        db.Tags.RemoveRange(await db.Tags.Where(t => t.UsuarioId == usuarioId).ToListAsync(ct));
        db.CategoriasOcultas.RemoveRange(await db.CategoriasOcultas.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        db.ComprasDetectadas.RemoveRange(await db.ComprasDetectadas.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        db.ChavesDeCaptura.RemoveRange(await db.ChavesDeCaptura.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        db.ChavesDeAcesso.RemoveRange(await db.ChavesDeAcesso.Where(c => c.UsuarioId == usuarioId).ToListAsync(ct));
        db.Compartilhamentos.RemoveRange(await db.Compartilhamentos.Where(c => c.DonoId == usuarioId || c.ConvidadoId == usuarioId).ToListAsync(ct));
        db.Usuarios.Remove(usuario);
        await db.SaveChangesAsync(ct);
    }

    private async Task ExigirAdministradorAsync(Guid usuarioId, CancellationToken ct)
    {
        if (!await EhAdministradorAsync(usuarioId, ct))
        {
            throw new AcessoNegadoException("Apenas administradores podem fazer isso.");
        }
    }

    private static string GerarSenhaTemporaria()
    {
        var caracteres = new char[TamanhoDaSenhaTemporaria];
        for (var i = 0; i < caracteres.Length; i++)
        {
            caracteres[i] = AlfabetoDeSenha[RandomNumberGenerator.GetInt32(AlfabetoDeSenha.Length)];
        }
        return new string(caracteres);
    }
}
