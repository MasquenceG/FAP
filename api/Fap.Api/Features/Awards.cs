using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

public record TallyDto(int NomineeId, int Votes);

/// <summary>Le palmarès d'une catégorie, présent seulement une fois l'année close.</summary>
public record AwardResultDto(IReadOnlyList<int> WinnerIds, IReadOnlyList<TallyDto> Tally);

public record AwardCategoryDto(int Id, string Title, int ProposedById, int? MyVote, int VoterCount, AwardResultDto? Result);

public record AwardsDto(int Year, bool Closed, IReadOnlyList<AwardCategoryDto> Categories);

public record NewCategory(string? Title);

public record AwardVoteUpdate(int? NomineeId);

public record CloseAwards(int? Year);

/// <summary>Les FAP Awards : des trophées votés en fin d'année. Tant que l'année n'est pas close, les votes restent secrets.</summary>
public static class AwardEndpoints
{
    private const int MaxTitle = 80;
    private const int MaxPerYear = 20;

    private static string ClosedKey(int year) => $"awards.{year}.closed";

    public static void MapAwards(this RouteGroupBuilder api)
    {
        api.MapGet("/awards", Get);
        api.MapGet("/awards/years", Years);
        api.MapPost("/awards/categories", AddCategory);
        api.MapDelete("/awards/categories/{id:int}", DeleteCategory);
        api.MapPut("/awards/categories/{id:int}/vote", Vote);
        api.MapPost("/awards/close", Close).AddEndpointFilter<AdminFilter>();
    }

    private static Task<bool> IsClosed(FapDb db, int year)
    {
        var key = ClosedKey(year);
        return db.AppSettings.AnyAsync(s => s.Key == key);
    }

    /// <summary>Qui gagne : tous ceux qui ont le plus de votes (ex æquo possibles), personne si personne n'a voté.</summary>
    private static AwardResultDto Result(IEnumerable<int> nomineeVotes)
    {
        var tally = nomineeVotes
            .GroupBy(n => n)
            .Select(g => new TallyDto(g.Key, g.Count()))
            .OrderByDescending(t => t.Votes)
            .ThenBy(t => t.NomineeId)
            .ToList();
        var best = tally.FirstOrDefault()?.Votes ?? 0;
        return new AwardResultDto(tally.Where(t => t.Votes == best).Select(t => t.NomineeId).ToList(), tally);
    }

    private static async Task<AwardsDto> Snapshot(FapDb db, int year, int me)
    {
        var closed = await IsClosed(db, year);
        var categories = await db.AwardCategories.AsNoTracking().Where(c => c.Year == year).OrderBy(c => c.Id).ToListAsync();
        var ids = categories.Select(c => c.Id).ToList();
        var votes = await db.AwardVotes.AsNoTracking().Where(v => ids.Contains(v.CategoryId)).ToListAsync();

        return new AwardsDto(year, closed, categories.Select(c =>
        {
            var mine = votes.Where(v => v.CategoryId == c.Id).ToList();
            return new AwardCategoryDto(
                c.Id, c.Title, c.ProposedById,
                mine.FirstOrDefault(v => v.VoterId == me)?.NomineeId,
                mine.Count,
                closed ? Result(mine.Select(v => v.NomineeId)) : null);
        }).ToList());
    }

    private static async Task<AwardsDto> Get(int? year, HttpContext http, FapDb db, Clock clock) =>
        await Snapshot(db, year ?? clock.Today.Year, MemberFilter.Current(http).Id);

    private static async Task<IEnumerable<int>> Years(FapDb db) =>
        await db.AwardCategories.AsNoTracking().Select(c => c.Year).Distinct().OrderByDescending(y => y).ToListAsync();

    private static async Task<IResult> AddCategory(NewCategory body, HttpContext http, FapDb db, Clock clock)
    {
        var title = body.Title?.Trim();
        if (title is not { Length: > 0 and <= MaxTitle })
        {
            return Results.BadRequest(new { error = $"Il faut un titre de {MaxTitle} caractères au plus." });
        }

        var year = clock.Today.Year;
        if (await IsClosed(db, year)) return Results.Conflict(new { error = "Les awards de cette année sont clos." });
        if (await db.AwardCategories.CountAsync(c => c.Year == year) >= MaxPerYear)
        {
            return Results.BadRequest(new { error = $"{MaxPerYear} catégories par an au plus." });
        }

        var me = MemberFilter.Current(http).Id;
        db.AwardCategories.Add(new AwardCategory { Year = year, Title = title, ProposedById = me });
        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db, year, me));
    }

    private static async Task<IResult> DeleteCategory(int id, HttpContext http, FapDb db)
    {
        var category = await db.AwardCategories.FirstOrDefaultAsync(c => c.Id == id);
        if (category is null) return Results.NotFound();

        var me = MemberFilter.Current(http);
        if (category.ProposedById != me.Id && !me.IsAdmin) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (await IsClosed(db, category.Year)) return Results.Conflict(new { error = "Les awards de cette année sont clos." });

        await db.AwardVotes.Where(v => v.CategoryId == id).ExecuteDeleteAsync();
        db.AwardCategories.Remove(category);
        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db, category.Year, me.Id));
    }

    private static async Task<IResult> Vote(int id, AwardVoteUpdate body, HttpContext http, FapDb db)
    {
        var category = await db.AwardCategories.FirstOrDefaultAsync(c => c.Id == id);
        if (category is null) return Results.NotFound();
        if (await IsClosed(db, category.Year)) return Results.Conflict(new { error = "Les awards de cette année sont clos." });

        if (body.NomineeId is { } nomineeId && !await db.Members.AnyAsync(m => m.Id == nomineeId))
        {
            return Results.BadRequest(new { error = "Ce membre n'existe pas." });
        }

        var me = MemberFilter.Current(http).Id;
        var vote = await db.AwardVotes.FirstOrDefaultAsync(v => v.CategoryId == id && v.VoterId == me);
        if (body.NomineeId is not { } nominee)
        {
            if (vote is not null) db.AwardVotes.Remove(vote);
        }
        else if (vote is null)
        {
            db.AwardVotes.Add(new AwardVote { CategoryId = id, VoterId = me, NomineeId = nominee });
        }
        else
        {
            vote.NomineeId = nominee;
        }

        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db, category.Year, me));
    }

    private static async Task<IResult> Close(CloseAwards body, HttpContext http, FapDb db, Clock clock, Notifier notifier)
    {
        var year = body.Year ?? clock.Today.Year;
        if (!await db.AwardCategories.AnyAsync(c => c.Year == year))
        {
            return Results.BadRequest(new { error = "Aucune catégorie cette année-là." });
        }

        if (await IsClosed(db, year)) return Results.Conflict(new { error = "Ces awards sont déjà clos." });

        db.AppSettings.Add(new AppSetting { Key = ClosedKey(year), Value = "1" });
        await db.SaveChangesAsync();

        var me = MemberFilter.Current(http).Id;
        var others = await db.Members.Where(m => m.Id != me).Select(m => m.Id).ToListAsync();
        await notifier.NotifyAsync(others, new PushMessage($"FAP Awards {year}", "Les résultats sont là. Viens voir qui a gagné.", "/groupe/awards"));

        return Results.Ok(await Snapshot(db, year, me));
    }
}
