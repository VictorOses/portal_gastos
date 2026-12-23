using System.Text.Json;
using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Dtos;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Excecoes;
using Microsoft.EntityFrameworkCore;

namespace ApiPortalGastos.Application.Servicos;

/// <summary>Entrar com a biometria do aparelho (chave de acesso). A senha continua valendo.</summary>
public class ChaveDeAcessoService(
    IAppDbContext db, IVerificadorDeChaveDeAcesso verificador, PedidosDeChaveDeAcesso pedidos, IHasherDeSenha hasher, AuthService auth)
{
    public async Task<IReadOnlyList<ChaveDeAcessoDto>> ListarAsync(Guid usuarioId, CancellationToken ct)
    {
        var chaves = await db.ChavesDeAcesso.AsNoTracking().Where(c => c.UsuarioId == usuarioId).OrderBy(c => c.CriadoEm).ToListAsync(ct);
        return chaves.Select(ChaveDeAcessoDto.De).ToList();
    }

    /// <summary>
    /// Primeiro passo para ativar. Pede a senha, para quem pegar o app aberto não cadastrar a própria biometria;
    /// só dispensa logo depois de entrar, quando a pessoa acabou de provar quem é.
    /// </summary>
    public async Task<PedidoDeChaveDeAcessoDto> PrepararCriacaoAsync(Guid usuarioId, string? senha, bool acabouDeEntrar, CancellationToken ct)
    {
        var usuario = await db.Usuarios.AsNoTracking().FirstOrDefaultAsync(u => u.Id == usuarioId, ct)
            ?? throw new NaoAutorizadoException("Sessão inválida. Entre novamente.");

        if (string.IsNullOrEmpty(senha))
        {
            if (!acabouDeEntrar) throw new RegraDeNegocioException("Confirme sua senha para ativar.");
        }
        else if (!hasher.Verificar(senha, usuario.SenhaHash))
        {
            throw new RegraDeNegocioException("Senha incorreta.");
        }

        var existentes = await db.ChavesDeAcesso.Where(c => c.UsuarioId == usuarioId).Select(c => c.Credencial).ToListAsync(ct);
        ExigirVaga(existentes.Count);
        return Guardar(verificador.PedirCriacao(usuario, existentes), usuarioId);
    }

    public async Task<ChaveDeAcessoDto> CriarAsync(Guid usuarioId, CriarChaveDeAcessoRequest request, CancellationToken ct)
    {
        var pedido = pedidos.Retirar(request.Id, usuarioId)
            ?? throw new RegraDeNegocioException("O pedido venceu. Tente ativar de novo.");
        var criada = await verificador.ConferirCriacaoAsync(pedido, request.Resposta, ct)
            ?? throw new RegraDeNegocioException("Não deu para confirmar a resposta do aparelho. Tente de novo.");

        if (await db.ChavesDeAcesso.AnyAsync(c => c.Credencial == criada.Credencial, ct))
        {
            throw new ConflitoException("Este aparelho já está ativado.");
        }
        ExigirVaga(await db.ChavesDeAcesso.CountAsync(c => c.UsuarioId == usuarioId, ct));

        var chave = new ChaveDeAcesso(usuarioId, criada.Credencial, criada.ChavePublica, criada.Contador, request.Aparelho);
        db.ChavesDeAcesso.Add(chave);
        await db.SaveChangesAsync(ct);
        return ChaveDeAcessoDto.De(chave);
    }

    public async Task RemoverAsync(Guid usuarioId, Guid id, CancellationToken ct)
    {
        var chave = await db.ChavesDeAcesso.FirstOrDefaultAsync(c => c.Id == id && c.UsuarioId == usuarioId, ct)
            ?? throw new NaoEncontradoException("Aparelho não encontrado.");
        db.ChavesDeAcesso.Remove(chave);
        await db.SaveChangesAsync(ct);
    }

    public PedidoDeChaveDeAcessoDto PrepararEntrada() => Guardar(verificador.PedirEntrada(), usuarioId: null);

    public async Task<AuthResponse> EntrarAsync(EntrarComChaveDeAcessoRequest request, CancellationToken ct)
    {
        // Mesma mensagem para pedido vencido, chave removida e assinatura errada: não ajuda quem estiver tentando adivinhar
        const string recusa = "Não deu para entrar com a biometria. Use sua senha.";

        var pedido = pedidos.Retirar(request.Id, usuarioId: null) ?? throw new NaoAutorizadoException(recusa);
        var credencial = verificador.LerCredencial(request.Resposta) ?? throw new NaoAutorizadoException(recusa);
        var chave = await db.ChavesDeAcesso.FirstOrDefaultAsync(c => c.Credencial == credencial, ct)
            ?? throw new NaoAutorizadoException(recusa);
        var contador = await verificador.ConferirEntradaAsync(pedido, request.Resposta, chave, ct)
            ?? throw new NaoAutorizadoException(recusa);
        var usuario = await db.Usuarios.AsNoTracking().FirstOrDefaultAsync(u => u.Id == chave.UsuarioId, ct)
            ?? throw new NaoAutorizadoException(recusa);

        chave.RegistrarUso(contador);
        await db.SaveChangesAsync(ct);
        return auth.AbrirSessao(usuario);
    }

    private PedidoDeChaveDeAcessoDto Guardar(string pedido, Guid? usuarioId)
    {
        using var json = JsonDocument.Parse(pedido);
        return new PedidoDeChaveDeAcessoDto(pedidos.Guardar(pedido, usuarioId), json.RootElement.Clone());
    }

    private static void ExigirVaga(int quantidade)
    {
        if (quantidade >= ChaveDeAcesso.MaximoPorUsuario)
        {
            throw new RegraDeNegocioException($"Você já tem {ChaveDeAcesso.MaximoPorUsuario} aparelhos ativados. Remova um para ativar outro.");
        }
    }
}
