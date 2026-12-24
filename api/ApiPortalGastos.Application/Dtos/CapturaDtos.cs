using System.ComponentModel.DataAnnotations;
using ApiPortalGastos.Domain.Entidades;
using ApiPortalGastos.Domain.Entidades.Enum;

namespace ApiPortalGastos.Application.Dtos;

/// <param name="Texto">Corpo da notificação do banco, como o atalho do iPhone o recebeu.</param>
/// <param name="Local">Localização atual do iPhone, em texto (opcional). Sem validação: um local estranho não pode custar o aviso.</param>
public sealed record CapturaRequest(
    [Required(ErrorMessage = "Informe o texto da notificação.")]
    [StringLength(2000, ErrorMessage = "O texto da notificação é longo demais.")]
    string Texto,
    string? Local = null);

/// <param name="Local">Vazio apaga o local.</param>
public sealed record LocalDaCompraRequest(string? Local);

public enum EstadoDaCaptura
{
    /// <summary>Compra reconhecida e guardada como aviso.</summary>
    Registrada,
    /// <summary>Esse aviso já tinha chegado; no máximo ganhou o local que faltava.</summary>
    Duplicada,
    /// <summary>O texto não é de uma compra conhecida; nada foi guardado.</summary>
    Ignorada,
}

public sealed record CapturaResultadoDto(EstadoDaCaptura Estado);

/// <param name="NomeDoCartao">Só quando o banco não informa o final.</param>
/// <param name="Hora">Formato HH:mm, horário de Brasília.</param>
public sealed record CompraDetectadaDto(
    Guid Id, string Loja, decimal Valor, DateOnly Data, string Hora, string FinalDoCartao, StatusCompraDetectada Status, string? Local,
    string? NomeDoCartao = null)
{
    public static CompraDetectadaDto De(CompraDetectada c) =>
        new(c.Id, c.Loja, c.Valor, c.Data, c.Hora.ToString("HH:mm"), c.FinalDoCartao, c.Status, c.Local, c.NomeDoCartao);
}

public sealed record ChaveDeCapturaDto(bool Ativa, string? Prefixo, DateTime? CriadaEm, DateTime? UltimoUsoEm)
{
    public static ChaveDeCapturaDto Nenhuma { get; } = new(false, null, null, null);

    public static ChaveDeCapturaDto De(ChaveDeCaptura c) => new(c.Ativa, c.Prefixo, c.CriadoEm, c.UltimoUsoEm);
}

/// <param name="Chave">Aparece só nesta resposta: não é possível consultá-la depois.</param>
public sealed record ChaveGeradaDto(string Chave, ChaveDeCapturaDto Status);
