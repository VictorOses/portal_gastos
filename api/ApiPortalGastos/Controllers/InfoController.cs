using ApiPortalGastos.Infra.Data.Demo;
using ApiPortalGastos.IoC;
using Microsoft.AspNetCore.Mvc;

namespace ApiPortalGastos.Controllers;

public sealed record CredenciaisDemoDto(string Email, string Senha);

/// <param name="ModoDemo">true = banco em memória com dados de exemplo (só em desenvolvimento).</param>
/// <param name="CredenciaisDemo">Usuário de teste, preenchido apenas no modo demonstração.</param>
public sealed record InfoDto(bool ModoDemo, CredenciaisDemoDto? CredenciaisDemo);

/// <summary>Informações públicas sobre a API (usadas pela tela de login).</summary>
[ApiController]
[Route("api/info")]
public class InfoController(IConfiguration configuration) : ControllerBase
{
    [HttpGet]
    public ActionResult<InfoDto> Obter()
    {
        var modoDemo = DependencyInjection.ModoDemoAtivo(configuration);
        return Ok(new InfoDto(modoDemo, modoDemo ? new CredenciaisDemoDto(DadosDemo.Email, DadosDemo.Senha) : null));
    }
}
