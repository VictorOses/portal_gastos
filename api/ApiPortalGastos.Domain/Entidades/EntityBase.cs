namespace ApiPortalGastos.Domain.Entidades;

public abstract class EntityBase
{
    protected EntityBase(Guid? id = null)
    {
        Id = id ?? Guid.NewGuid();
        CriadoEm = DateTime.UtcNow;
    }

    public Guid Id { get; private set; }

    public DateTime CriadoEm { get; private set; }
}
