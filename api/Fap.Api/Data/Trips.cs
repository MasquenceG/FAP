namespace Fap.Api.Data;

public enum WeekStatus
{
    /// <summary>Possible : pas de congés posés, mais ça pourrait se faire.</summary>
    Possible,
    Impossible,

    /// <summary>Congés déjà posés.</summary>
    Booked,
}

/// <summary>Ce qu'un membre dit d'une semaine de vacances (du samedi au samedi). Sans ligne, on ne sait pas.</summary>
public class WeekAvailability
{
    public int MemberId { get; set; }

    /// <summary>Le samedi qui ouvre la semaine.</summary>
    public DateOnly WeekStart { get; set; }

    public WeekStatus Status { get; set; }
}

public enum TripKind
{
    Summer,
    Ski,
}

public enum TripStatus
{
    Planning,
    Ready,
    Done,
    Cancelled,
}

/// <summary>Les étapes de l'organisation, dans l'ordre. Chacune se clôt par une décision de l'admin.</summary>
public enum TripStage
{
    Dates,
    Budget,
    Destination,
    Lodging,
    Transport,
    Checklist,
}

public enum SkiLevel
{
    Beginner,
    Intermediate,
    Advanced,
    Expert,
}

public class Trip
{
    public int Id { get; set; }
    public required string Title { get; set; }
    public TripKind Kind { get; set; }
    public TripStatus Status { get; set; }

    /// <summary>L'étape en cours (la dernière une fois le voyage prêt).</summary>
    public TripStage Stage { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    /// <summary>Quand l'étape en cours s'est ouverte : on ne relance pas le jour même.</summary>
    public DateTime StageOpenedAtUtc { get; set; }

    // Ce que les étapes ont décidé.
    public DateOnly? WeekStart { get; set; }
    public int? BudgetPerPerson { get; set; }
    public string? Destination { get; set; }

    /// <summary>Le logement retenu. Simple identifiant, sans clé étrangère : l'option dépend déjà du voyage.</summary>
    public int? ChosenLodgingId { get; set; }

    // L'archive.
    public int? FinalCost { get; set; }
    public string? AlbumUrl { get; set; }

    public List<TripMember> Members { get; set; } = [];
    public List<TripOption> Options { get; set; } = [];
    public List<TripCar> Cars { get; set; } = [];
    public List<TripTask> Tasks { get; set; } = [];
}

/// <summary>La participation d'un membre à un voyage. Un membre qui ne part pas garde la lecture.</summary>
public class TripMember
{
    public int TripId { get; set; }
    public int MemberId { get; set; }
    public bool Going { get; set; } = true;
    public int GuestCount { get; set; }
    public SkiLevel? SkiLevel { get; set; }
    public bool NeedsRental { get; set; }
    public bool NeedsPass { get; set; }
}

/// <summary>Une proposition à une étape : une semaine, un budget, une destination ou un logement.</summary>
public class TripOption
{
    public int Id { get; set; }
    public int TripId { get; set; }
    public TripStage Stage { get; set; }
    public required string Label { get; set; }
    public int CreatedById { get; set; }
    public DateOnly? WeekStart { get; set; }

    /// <summary>Budget par personne, prix total d'un logement, ou forfait 6 jours d'une station.</summary>
    public int? Amount { get; set; }

    public string? Url { get; set; }
    public string? Note { get; set; }

    public List<TripVote> Votes { get; set; } = [];
}

/// <summary>Un vote d'approbation : le membre trouve que cette option lui va.</summary>
public class TripVote
{
    public int OptionId { get; set; }
    public int MemberId { get; set; }
}

public class TripCar
{
    public int Id { get; set; }
    public int TripId { get; set; }
    public int DriverId { get; set; }

    /// <summary>Places passagers, sans compter le conducteur.</summary>
    public int Seats { get; set; }

    public List<TripSeat> Passengers { get; set; } = [];
}

public class TripSeat
{
    public int CarId { get; set; }
    public int MemberId { get; set; }
}

public class TripTask
{
    public int Id { get; set; }
    public int TripId { get; set; }
    public required string Label { get; set; }
    public int? AssigneeId { get; set; }
    public DateOnly? DueDate { get; set; }
    public bool Done { get; set; }
}
