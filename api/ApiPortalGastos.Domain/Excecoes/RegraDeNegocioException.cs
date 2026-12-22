namespace ApiPortalGastos.Domain.Excecoes;

/// <summary>Violação de regra de negócio. A API devolve 400 com a mensagem para o usuário.</summary>
public class RegraDeNegocioException(string mensagem) : Exception(mensagem);

/// <summary>Recurso inexistente ou de outro usuário. A API devolve 404.</summary>
public class NaoEncontradoException(string mensagem) : Exception(mensagem);

/// <summary>Credenciais inválidas. A API devolve 401.</summary>
public class NaoAutorizadoException(string mensagem) : Exception(mensagem);

/// <summary>Usuário autenticado, mas sem permissão para a ação (ex.: não é administrador). A API devolve 403.</summary>
public class AcessoNegadoException(string mensagem) : Exception(mensagem);

/// <summary>Conflito com dados existentes (ex.: e-mail já cadastrado). A API devolve 409.</summary>
public class ConflitoException(string mensagem) : Exception(mensagem);

/// <summary>Um serviço externo não respondeu ou atingiu o limite. A API devolve 503 com a mensagem para o usuário.</summary>
public class ServicoIndisponivelException(string mensagem) : Exception(mensagem);
