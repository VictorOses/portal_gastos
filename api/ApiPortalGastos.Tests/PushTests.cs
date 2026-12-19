using ApiPortalGastos.Application.Abstracoes;
using ApiPortalGastos.Application.Servicos;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace ApiPortalGastos.Tests;

/// <summary>Inscrições Web Push e envio (best-effort). Dados fictícios; nunca chama rede de verdade nos testes
/// porque as chaves VAPID (<see cref="PushConfig"/>) nunca estão configuradas de verdade aqui.</summary>
public class PushServiceTests
{
    private readonly Ambiente _amb = new();
    private readonly CancellationToken _ct = CancellationToken.None;

    private PushService Push(PushConfig? config = null) =>
        new(_amb.NovoContexto(), config ?? SemConfiguracao(), NullLogger<PushService>.Instance);

    private static PushConfig SemConfiguracao() => new(null, null);

    private static PushConfig ComChavesFicticias() => new("chave-publica-de-teste", "chave-privada-de-teste");

    [Fact]
    public async Task Inscrever_cria_registro()
    {
        await Push().InscreverAsync(_amb.UsuarioId, "https://push.exemplo/1", "p256dh", "auth", _ct);

        var salva = await _amb.NovoContexto().InscricoesPush.SingleAsync(_ct);
        Assert.Equal(("https://push.exemplo/1", "p256dh", "auth", _amb.UsuarioId),
            (salva.Endpoint, salva.ChaveP256dh, salva.ChaveAuth, salva.UsuarioId));
    }

    [Fact]
    public async Task Inscrever_de_novo_com_mesmo_endpoint_atualiza_em_vez_de_duplicar()
    {
        await Push().InscreverAsync(_amb.UsuarioId, "https://push.exemplo/1", "p256dh-antigo", "auth-antigo", _ct);

        await Push().InscreverAsync(_amb.UsuarioId, "https://push.exemplo/1", "p256dh-novo", "auth-novo", _ct);

        var salva = Assert.Single(await _amb.NovoContexto().InscricoesPush.ToListAsync(_ct));
        Assert.Equal(("p256dh-novo", "auth-novo"), (salva.ChaveP256dh, salva.ChaveAuth));
    }

    [Fact]
    public async Task Remover_apaga_a_inscricao()
    {
        await Push().InscreverAsync(_amb.UsuarioId, "https://push.exemplo/1", "p256dh", "auth", _ct);

        await Push().RemoverAsync(_amb.UsuarioId, "https://push.exemplo/1", _ct);

        Assert.Empty(await _amb.NovoContexto().InscricoesPush.ToListAsync(_ct));
    }

    [Fact]
    public async Task Remover_inscricao_inexistente_nao_lanca_erro() =>
        await Push().RemoverAsync(_amb.UsuarioId, "https://push.exemplo/nao-existe", _ct);

    [Fact]
    public async Task Enviar_sem_configuracao_vapid_nao_lanca_erro_e_nao_mexe_nas_inscricoes()
    {
        await Push().InscreverAsync(_amb.UsuarioId, "https://push.exemplo/1", "p256dh", "auth", _ct);

        await Push(SemConfiguracao()).EnviarAsync(_amb.UsuarioId, "Compra detectada", "Loja — R$ 9,99", _ct);

        Assert.Single(await _amb.NovoContexto().InscricoesPush.ToListAsync(_ct));
    }

    [Fact]
    public async Task Enviar_sem_nenhuma_inscricao_nao_lanca_erro() =>
        await Push(ComChavesFicticias()).EnviarAsync(_amb.UsuarioId, "Compra detectada", "Loja — R$ 9,99", _ct);

    [Fact]
    public void Chave_publica_e_null_sem_configuracao() =>
        Assert.Null(Push().ObterChavePublica());

    [Fact]
    public void Chave_publica_vem_da_configuracao_quando_existe() =>
        Assert.Equal("chave-publica-de-teste", Push(ComChavesFicticias()).ObterChavePublica());

    [Fact]
    public void Assunto_tem_valor_padrao_quando_nao_configurado() =>
        Assert.Equal("mailto:contato@portalgastos.app", new PushConfig("chave-publica", "chave-privada").Assunto);

    [Fact]
    public void Assunto_configurado_substitui_o_padrao() =>
        Assert.Equal("mailto:outro@dominio.com", new PushConfig("chave-publica", "chave-privada", "mailto:outro@dominio.com").Assunto);
}
