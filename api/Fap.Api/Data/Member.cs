namespace Fap.Api.Data;

public class Member
{
    public int Id { get; set; }
    public required string Name { get; set; }

    /// <summary>Identifiant d'icône, résolu en image par le front.</summary>
    public required string Icon { get; set; }

    public bool IsAdmin { get; set; }

    /// <summary>Secret du lien personnel. Tient lieu d'identifiant : il n'y a pas de mot de passe.</summary>
    public required string AccessKey { get; set; }

    /// <summary>Jour de la dernière relance envoyée : jamais plus d'une par jour.</summary>
    public DateOnly? LastRemindedOn { get; set; }
}
