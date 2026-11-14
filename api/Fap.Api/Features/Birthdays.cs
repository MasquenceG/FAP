using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Les dates d'anniversaire : calcul pur, sans accès à la base.</summary>
public static class BirthdayRules
{
    /// <summary>Un jour et un mois existent-ils ? Le 29 février compte (année bissextile).</summary>
    public static bool IsValid(int month, int day) =>
        month is >= 1 and <= 12 && day >= 1 && day <= DateTime.DaysInMonth(2024, month);

    /// <summary>Le jour où on fête l'anniversaire une année donnée : un 29 février se fête le 28 hors année bissextile.</summary>
    public static DateOnly Occurrence(int month, int day, int year) =>
        month == 2 && day == 29 && !DateTime.IsLeapYear(year)
            ? new DateOnly(year, 2, 28)
            : new DateOnly(year, month, day);

    /// <summary>Le prochain anniversaire, aujourd'hui compris.</summary>
    public static DateOnly Next(int month, int day, DateOnly today)
    {
        var occurrence = Occurrence(month, day, today.Year);
        return occurrence < today ? Occurrence(month, day, today.Year + 1) : occurrence;
    }

    public static int DaysUntil(int month, int day, DateOnly today) => Next(month, day, today).DayNumber - today.DayNumber;
}

public record BirthdayDto(int MemberId, int Month, int Day, int DaysUntil);

public record BirthdayUpdate(int? Month, int? Day);

public static class BirthdayEndpoints
{
    public static void MapBirthdays(this RouteGroupBuilder api)
    {
        api.MapPut("/me/birthday", SetMine);
        api.MapGet("/birthdays", List);
    }

    private static async Task<IResult> SetMine(BirthdayUpdate body, HttpContext http, FapDb db)
    {
        if (body.Month.HasValue != body.Day.HasValue)
        {
            return Results.BadRequest(new { error = "Il faut le mois et le jour, ou aucun des deux." });
        }

        if (body.Month is { } month && body.Day is { } day && !BirthdayRules.IsValid(month, day))
        {
            return Results.BadRequest(new { error = "Cette date n'existe pas." });
        }

        var me = await db.Members.FirstAsync(m => m.Id == MemberFilter.Current(http).Id);
        me.BirthMonth = body.Month;
        me.BirthDay = body.Day;
        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    /// <summary>Ceux qui ont renseigné leur date, du plus proche au plus lointain.</summary>
    private static async Task<IEnumerable<BirthdayDto>> List(FapDb db, Clock clock)
    {
        var today = clock.Today;
        var members = await db.Members.AsNoTracking().Where(m => m.BirthMonth != null && m.BirthDay != null).ToListAsync();
        return members
            .Select(m => new BirthdayDto(m.Id, m.BirthMonth!.Value, m.BirthDay!.Value, BirthdayRules.DaysUntil(m.BirthMonth.Value, m.BirthDay.Value, today)))
            .OrderBy(b => b.DaysUntil)
            .ThenBy(b => b.MemberId)
            .ToList();
    }
}
