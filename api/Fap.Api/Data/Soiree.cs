namespace Fap.Api.Data;

/// <summary>La fiche « chez moi » d'un membre : au plus une par membre.</summary>
public class Place
{
    public int MemberId { get; set; }
    public required string Name { get; set; }
    public string Address { get; set; } = "";

    /// <summary>Couchages disponibles en plus du lit de l'hôte.</summary>
    public int Beds { get; set; }

    public string Parking { get; set; } = "";
    public string Notes { get; set; } = "";
}

/// <summary>Les +1 qu'un membre amène à une soirée. Pas de ligne, pas d'invité.</summary>
public class EventGuest
{
    public int PollId { get; set; }
    public int MemberId { get; set; }
    public int Count { get; set; }
}

/// <summary>Une ligne de « qui amène quoi » pour une soirée.</summary>
public class EventItem
{
    public int Id { get; set; }
    public int PollId { get; set; }
    public required string Label { get; set; }

    /// <summary>Celui qui s'en charge, ou personne pour l'instant.</summary>
    public int? MemberId { get; set; }

    public int CreatedById { get; set; }
}
