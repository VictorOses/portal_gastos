using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

public class AuthService(IAppDbContext db, IHasherDeSenha hasher, IGeradorDeToken geradorDeToken)
{
    public async Task<AuthResponse> RegistrarAsync(RegistrarRequest request, CancellationToken ct)
    {
        var email = Usuario.NormalizarEmail(request.Email);
        if (await db.Usuarios.AnyAsync(u => u.Email == email, ct))
        {
            throw new ConflitoException("Já existe uma conta com este e-mail.");
        }

        var usuario = new Usuario(request.Nome, email, hasher.Gerar(request.Senha), request.Administrador);
        db.Usuarios.Add(usuario);
        db.Tags.AddRange(TagService.Sugeridas(usuario.Id));
        await db.SaveChangesAsync(ct);

        return AbrirSessao(usuario);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var usuario = await db.Usuarios.FirstOrDefaultAsync(u => u.Email == email, ct);

        // Mesma mensagem para e-mail inexistente e senha errada, para não revelar quais e-mails têm conta
        if (usuario is null || !hasher.Verificar(request.Senha, usuario.SenhaHash))
        {
            throw new NaoAutorizadoException("E-mail ou senha incorretos.");
        }

        return AbrirSessao(usuario);
    }

    public async Task<UsuarioDto> ObterAsync(Guid usuarioId, CancellationToken ct)
    {
        var usuario = await db.Usuarios.AsNoTracking().FirstOrDefaultAsync(u => u.Id == usuarioId, ct)
            ?? throw new NaoAutorizadoException("Sessão inválida. Entre novamente.");
        return UsuarioDto.De(usuario);
    }

    public async Task AlterarSenhaAsync(Guid usuarioId, AlterarSenhaRequest request, CancellationToken ct)
    {
        var usuario = await db.Usuarios.FirstOrDefaultAsync(u => u.Id == usuarioId, ct)
            ?? throw new NaoAutorizadoException("Sessão inválida. Entre novamente.");

        if (!hasher.Verificar(request.SenhaAtual, usuario.SenhaHash))
        {
            throw new RegraDeNegocioException("Senha atual incorreta.");
        }

        if (request.SenhaAtual == request.NovaSenha || hasher.Verificar(request.NovaSenha, usuario.SenhaHash))
        {
            throw new RegraDeNegocioException("A nova senha deve ser diferente da senha atual.");
        }

        usuario.DefinirSenhaHash(hasher.Gerar(request.NovaSenha));
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Emite o token. Só chamar depois de conferir quem é a pessoa (senha ou chave de acesso).</summary>
    internal AuthResponse AbrirSessao(Usuario usuario)
    {
        var (token, expiraEm) = geradorDeToken.Gerar(usuario);
        return new AuthResponse(token, expiraEm, UsuarioDto.De(usuario));
    }
}
