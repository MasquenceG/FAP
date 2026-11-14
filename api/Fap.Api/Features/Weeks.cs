using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Une semaine classée pour un voyage : qui peut, qui manque, combien ont déjà posé leurs congés.</summary>
public record RankedWeek(DateOnly WeekStart, IReadOnlyList<int> HoldingIds, IReadOnlyList<int> MissingIds, int BookedCount);

/// <summary>Règles des semaines de vacances, sans accès à la base.</summary>
public static class WeekRules
{
    /// <summary>Un voyage se fait à partir de 4 membres.</summary>
    public const int MinMembers = 4;

    /// <summary>Une semaine « tient » pour un membre s'il est possible ou si ses congés sont déjà posés.</summary>
    public static bool Holds(WeekStatus? status) => status is WeekStatus.Possible or WeekStatus.Booked;

    /// <summary>
    /// Les semaines qui tiennent pour au moins <see cref="MinMembers"/> membres : d'abord celles qui tiennent pour
    /// le plus de monde (les 5, puis les 4), puis celles avec le plus de congés déjà posés, puis les plus proches.
    /// Un membre sans réponse ne tient pas : on ne sait pas.
    /// </summary>
    public static List<RankedWeek> Rank(IReadOnlyCollection<int> memberIds, IEnumerable<WeekAvailability> declared, IEnumerable<DateOnly> weeks)
    {
        var statuses = declared.ToDictionary(w => (w.MemberId, w.WeekStart), w => w.Status);

        return weeks
            .Distinct()
            .Select(week =>
            {
                var holding = memberIds.Where(id => statuses.TryGetValue((id, week), out var s) && Holds(s)).ToList();
                var booked = memberIds.Count(id => statuses.TryGetValue((id, week), out var s) && s == WeekStatus.Booked);
                return new RankedWeek(week, holding, memberIds.Except(holding).ToList(), booked);
            })
            .Where(week => week.HoldingIds.Count >= MinMembers)
            .OrderByDescending(week => week.HoldingIds.Count)
            .ThenByDescending(week => week.BookedCount)
            .ThenBy(week => week.WeekStart)
            .ToList();
    }

    /// <summary>Le premier samedi strictement après aujourd'hui : la prochaine semaine qui s'ouvre.</summary>
    public static DateOnly NextSaturday(DateOnly today)
    {
        var days = ((int)DayOfWeek.Saturday - (int)today.DayOfWeek + 7) % 7;
        return today.AddDays(days == 0 ? 7 : days);
    }

    /// <summary>Des vacances ne se calent pas à la dernière minute : on saute les 6 premières semaines.</summary>
    public const int LeadWeeks = 6;

    /// <summary>Les semaines proposées, d'un samedi à l'autre, à partir de <see cref="LeadWeeks"/> semaines d'avance.</summary>
    public static List<DateOnly> Upcoming(DateOnly today, int count) =>
        Enumerable.Range(LeadWeeks, count).Select(i => NextSaturday(today).AddDays(7 * i)).ToList();
}

public record WeekStatusDto(int MemberId, WeekStatus? Status);

public record WeekDto(DateOnly WeekStart, IReadOnlyList<WeekStatusDto> Statuses);

/// <summary><c>Status</c> absent : on efface ce que j'avais déclaré.</summary>
public record WeekItem(DateOnly WeekStart, WeekStatus? Status);

public record WeeksUpdate(List<WeekItem>? Items);

public static class WeekEndpoints
{
    private const int MaxWeeks = 52;

    public static void MapWeeks(this RouteGroupBuilder api)
    {
        api.MapGet("/weeks", List);
        api.MapPut("/weeks", Put);
    }

    private static async Task<IEnumerable<WeekDto>> List(FapDb db, Clock clock, int count = 26)
    {
        var weeks = WeekRules.Upcoming(clock.Today, Math.Clamp(count, 1, MaxWeeks));
        var memberIds = await db.Members.OrderBy(m => m.Id).Select(m => m.Id).ToListAsync();
        var first = weeks[0];
        var last = weeks[^1];
        var declared = (await db.WeekAvailabilities.AsNoTracking()
                .Where(w => w.WeekStart >= first && w.WeekStart <= last)
                .ToListAsync())
            .ToDictionary(w => (w.MemberId, w.WeekStart), w => w.Status);

        return weeks.Select(week => new WeekDto(
            week,
            memberIds.Select(id => new WeekStatusDto(id, declared.TryGetValue((id, week), out var s) ? s : null)).ToList()));
    }

    private static async Task<IResult> Put(WeeksUpdate body, HttpContext http, FapDb db, Clock clock)
    {
        var today = clock.Today;
        if (body.Items is not { Count: > 0 and <= 100 }
            || body.Items.Any(i => i.WeekStart.DayOfWeek != DayOfWeek.Saturday || i.WeekStart < today || i.WeekStart > today.AddYears(2)))
        {
            return Results.BadRequest(new { error = "Il faut des samedis à venir, qui ouvrent chacun une semaine." });
        }

        var me = MemberFilter.Current(http).Id;
        var existing = await db.WeekAvailabilities.Where(w => w.MemberId == me).ToListAsync();

        // Si une semaine est envoyée deux fois, la dernière gagne.
        foreach (var item in body.Items)
        {
            var row = existing.FirstOrDefault(w => w.WeekStart == item.WeekStart);
            if (item.Status is null)
            {
                if (row is not null)
                {
                    db.Remove(row);
                    existing.Remove(row);
                }
            }
            else if (row is null)
            {
                row = new WeekAvailability { MemberId = me, WeekStart = item.WeekStart, Status = item.Status.Value };
                db.Add(row);
                existing.Add(row);
            }
            else
            {
                row.Status = item.Status.Value;
            }
        }

        await db.SaveChangesAsync();
        return Results.NoContent();
    }
}
