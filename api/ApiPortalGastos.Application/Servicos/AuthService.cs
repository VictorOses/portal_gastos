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

        var usuario = new Usuario(request.Nome, email, hasher.Gerar(request.Senha));
        db.Usuarios.Add(usuario);
        db.Tags.AddRange(TagService.Sugeridas(usuario.Id));
        await db.SaveChangesAsync(ct);

        return CriarResposta(usuario);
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

        return CriarResposta(usuario);
    }

    public async Task<UsuarioDto> ObterAsync(Guid usuarioId, CancellationToken ct)
    {
        var usuario = await db.Usuarios.AsNoTracking().FirstOrDefaultAsync(u => u.Id == usuarioId, ct)
            ?? throw new NaoAutorizadoException("Sessão inválida. Entre novamente.");
        return UsuarioDto.De(usuario);
    }

    private AuthResponse CriarResposta(Usuario usuario)
    {
        var (token, expiraEm) = geradorDeToken.Gerar(usuario);
        return new AuthResponse(token, expiraEm, UsuarioDto.De(usuario));
    }
}
