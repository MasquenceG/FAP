using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

public enum Availability
{
    Unknown,
    Free,
    Busy,
}

/// <summary>Dispos déclarées par les membres sur une période. Un créneau jamais renseigné reste inconnu.</summary>
public class AvailabilityMap
{
    private readonly Dictionary<(int MemberId, DateOnly Date, DayPart Part), bool> _declared;

    private AvailabilityMap(Dictionary<(int, DateOnly, DayPart), bool> declared) => _declared = declared;

    public static async Task<AvailabilityMap> LoadAsync(FapDb db, DateOnly from, DateOnly to) =>
        new(await db.AvailabilityOverrides.AsNoTracking()
            .Where(o => o.Date >= from && o.Date <= to)
            .ToDictionaryAsync(o => (o.MemberId, o.Date, o.Part), o => o.IsFree));

    public Availability Of(int memberId, DateOnly date, DayPart part) =>
        !_declared.TryGetValue((memberId, date, part), out var isFree) ? Availability.Unknown
        : isFree ? Availability.Free
        : Availability.Busy;
}

public record SlotStatusDto(int MemberId, Availability Status);

public record SlotDto(DateOnly Date, DayPart Part, IReadOnlyList<SlotStatusDto> Statuses);

public record WeekendDto(DateOnly Friday, IReadOnlyList<SlotDto> Slots);

public record CalendarDto(IReadOnlyList<WeekendDto> Weekends);

/// <summary><c>Status</c> absent ou inconnu : on efface la dispo déclarée.</summary>
public record AvailabilityItem(DateOnly Date, DayPart Part, Availability? Status);

public record AvailabilityUpdate(List<AvailabilityItem> Items);

public static class AvailabilityEndpoints
{
    private const int MaxWeeks = 26;

    public static void MapAvailability(this RouteGroupBuilder api)
    {
        api.MapGet("/calendar", GetCalendar);
        api.MapPut("/availability", PutAvailability);
    }

    /// <summary>Les prochains week-ends, avec la dispo de chacun sur les trois créneaux habituels.</summary>
    private static async Task<CalendarDto> GetCalendar(FapDb db, Clock clock, int weeks = 8)
    {
        weeks = Math.Clamp(weeks, 1, MaxWeeks);
        var today = clock.Today;
        var firstFriday = FirstFriday(today);
        var memberIds = await db.Members.OrderBy(m => m.Id).Select(m => m.Id).ToListAsync();
        var map = await AvailabilityMap.LoadAsync(db, today, firstFriday.AddDays(7 * weeks));

        var weekends = Enumerable.Range(0, weeks)
            .Select(week => firstFriday.AddDays(7 * week))
            .Select(friday => new WeekendDto(
                friday,
                WeekendSlots(friday)
                    .Where(slot => slot.Date >= today)
                    .Select(slot => new SlotDto(
                        slot.Date,
                        slot.Part,
                        memberIds.Select(id => new SlotStatusDto(id, map.Of(id, slot.Date, slot.Part))).ToList()))
                    .ToList()))
            .ToList();

        return new CalendarDto(weekends);
    }

    /// <summary>Le vendredi du week-end en cours s'il n'est pas fini, sinon le prochain.</summary>
    private static DateOnly FirstFriday(DateOnly today)
    {
        var sinceFriday = ((int)today.DayOfWeek - (int)DayOfWeek.Friday + 7) % 7;
        return sinceFriday <= 1 ? today.AddDays(-sinceFriday) : today.AddDays(7 - sinceFriday);
    }

    private static (DateOnly Date, DayPart Part)[] WeekendSlots(DateOnly friday) =>
    [
        (friday, DayPart.Evening),
        (friday.AddDays(1), DayPart.Day),
        (friday.AddDays(1), DayPart.Evening),
    ];

    private static async Task<IResult> PutAvailability(AvailabilityUpdate body, HttpContext http, FapDb db, Clock clock)
    {
        var me = MemberFilter.Current(http).Id;
        var today = clock.Today;
        if (body.Items is not { Count: > 0 and <= 100 } || body.Items.Any(i => i.Date < today || i.Date > today.AddYears(2)))
        {
            return Results.BadRequest(new { error = "Créneaux invalides ou déjà passés." });
        }

        var dates = body.Items.Select(i => i.Date).Distinct().ToList();
        var existing = await db.AvailabilityOverrides
            .Where(o => o.MemberId == me && dates.Contains(o.Date))
            .ToListAsync();

        foreach (var item in body.Items)
        {
            var row = existing.FirstOrDefault(o => o.Date == item.Date && o.Part == item.Part);
            if (item.Status is null or Availability.Unknown)
            {
                if (row is not null)
                {
                    db.Remove(row);
                    existing.Remove(row);
                }

                continue;
            }

            var isFree = item.Status == Availability.Free;
            if (row is null)
            {
                row = new AvailabilityOverride { MemberId = me, Date = item.Date, Part = item.Part, IsFree = isFree };
                db.Add(row);
                existing.Add(row);
            }
            else
            {
                row.IsFree = isFree;
            }
        }

        await db.SaveChangesAsync();
        return Results.NoContent();
    }
}
