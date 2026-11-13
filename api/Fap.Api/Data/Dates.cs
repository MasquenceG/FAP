namespace Fap.Api.Data;

/// <summary>Moitié de journée d'un créneau : la journée (dès midi) ou la soirée.</summary>
public enum DayPart
{
    Day,
    Evening,
}

/// <summary>Les trois créneaux habituels d'un week-end.</summary>
public enum WeeklySlot
{
    FriEvening,
    SatDay,
    SatEvening,
}

/// <summary>Habitude d'un membre : « le vendredi soir, je suis en général libre (ou pris) ».</summary>
public class RecurringAvailability
{
    public int MemberId { get; set; }
    public WeeklySlot Slot { get; set; }
    public bool IsFree { get; set; }
}

/// <summary>Dispo ponctuelle d'un membre sur un créneau précis. Elle l'emporte sur l'habitude.</summary>
public class AvailabilityOverride
{
    public int MemberId { get; set; }
    public DateOnly Date { get; set; }
    public DayPart Part { get; set; }
    public bool IsFree { get; set; }
}

public enum PollStatus
{
    Open,
    Locked,
    Cancelled,
}

public class Poll
{
    public int Id { get; set; }
    public required string Title { get; set; }
    public int CreatedById { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public PollStatus Status { get; set; }

    /// <summary>Créneau retenu, une fois le sondage verrouillé.</summary>
    public int? LockedSlotId { get; set; }

    /// <summary>Secret de la page de partage : l'aperçu est public, mais pas devinable.</summary>
    public string ShareToken { get; set; } = "";

    public List<PollSlot> Slots { get; set; } = [];
}

public class PollSlot
{
    public int Id { get; set; }
    public int PollId { get; set; }
    public DateOnly Date { get; set; }
    public DayPart Part { get; set; }
    public List<Vote> Votes { get; set; } = [];
}

public enum VoteAnswer
{
    Yes,
    Maybe,
    No,
}

public class Vote
{
    public int PollSlotId { get; set; }
    public int MemberId { get; set; }
    public VoteAnswer Answer { get; set; }
}
