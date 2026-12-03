using System.Globalization;
using System.Text;
using ApiPortalGastos.Domain.Excecoes;

namespace ApiPortalGastos.Application.Financas.Faturas;

/// <summary>Leitura de CSV comum aos leitores de cada banco (campos podem vir entre aspas; sem quebra de linha dentro do campo).</summary>
internal static class LeitorCsv
{
    private const int LinhasMaximas = 2000;

    /// <summary>Confere o cabeçalho e devolve os campos de cada linha preenchida.</summary>
    public static IReadOnlyList<(int Numero, string[] Campos)> Ler(string conteudo, char separador, string[] cabecalho, string banco)
    {
        var linhas = (conteudo ?? string.Empty).TrimStart('﻿').ReplaceLineEndings("\n").Split('\n');
        if (linhas.Length > LinhasMaximas) throw new RegraDeNegocioException($"A fatura tem linhas demais (máximo de {LinhasMaximas}).");

        var primeira = Separar(linhas[0], separador).Select(c => c.Trim());
        if (!primeira.SequenceEqual(cabecalho, StringComparer.OrdinalIgnoreCase))
        {
            throw new RegraDeNegocioException($"O arquivo não está no formato de fatura em CSV do {banco}. O banco pode ter mudado o layout.");
        }

        var resultado = new List<(int, string[])>();
        for (var i = 1; i < linhas.Length; i++)
        {
            if (string.IsNullOrWhiteSpace(linhas[i])) continue;
            var campos = Separar(linhas[i], separador);
            if (campos.Length != cabecalho.Length) throw Erro(i + 1, "quantidade de colunas inesperada");
            resultado.Add((i + 1, campos));
        }
        return resultado;
    }

    public static DateOnly Data(string texto, int numero, params string[] formatos) =>
        DateOnly.TryParseExact(texto.Trim(), formatos, CultureInfo.InvariantCulture, DateTimeStyles.None, out var data)
            ? data
            : throw Erro(numero, "data inválida");

    /// <summary>Aceita "5.40", "5,40" e "- 1.801,89" (como fica quando o arquivo é salvo pelo Excel em português).</summary>
    public static decimal Valor(string texto, int numero)
    {
        var limpo = new string(texto.Where(c => !char.IsWhiteSpace(c)).ToArray()).Replace("R$", string.Empty);
        if (limpo.Contains(',')) limpo = limpo.Replace(".", string.Empty).Replace(',', '.');

        // Mais de 2 casas indicaria um separador de milhar sendo lido como decimal ("1.801")
        var casas = limpo.IndexOf('.') < 0 ? 0 : limpo.Length - limpo.IndexOf('.') - 1;
        return casas <= 2 && decimal.TryParse(limpo, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var valor)
            ? valor
            : throw Erro(numero, "valor inválido");
    }

    public static RegraDeNegocioException Erro(int numero, string motivo) => new($"Linha {numero} da fatura: {motivo}.");

    private static string[] Separar(string linha, char separador)
    {
        var campos = new List<string>();
        var atual = new StringBuilder();
        var entreAspas = false;

        for (var i = 0; i < linha.Length; i++)
        {
            var c = linha[i];
            if (c == '"')
            {
                if (entreAspas && i + 1 < linha.Length && linha[i + 1] == '"') { atual.Append('"'); i++; }
                else entreAspas = !entreAspas;
            }
            else if (c == separador && !entreAspas)
            {
                campos.Add(atual.ToString());
                atual.Clear();
            }
            else
            {
                atual.Append(c);
            }
        }
        campos.Add(atual.ToString());
        return [.. campos];
    }
}
