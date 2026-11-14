using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>
/// Une proposition. Chaque étape lit ce qui la concerne et ignore le reste : une semaine (dates), des euros par
/// personne (budget), un libellé (destination, logement) ; le lien ne sert qu'au logement.
/// </summary>
public record NewOption(string? Label, DateOnly? WeekStart, int? Amount, string? Url, string? Note);

public record VoteBody(bool Approve);

/// <summary>Sans option, c'est l'option la plus approuvée qui est retenue.</summary>
public record CloseStage(int? OptionId);

public static class TripStageEndpoints
{
    private const int MaxAmount = 1_000_000;

    public static void MapTripStages(this RouteGroupBuilder api)
    {
        api.MapPost("/trips/{id:int}/options", AddOption);
        api.MapPut("/trips/{id:int}/options/{optionId:int}/vote", Vote);
        api.MapDelete("/trips/{id:int}/options/{optionId:int}", DeleteOption);
        api.MapPost("/trips/{id:int}/close-stage", Close).AddEndpointFilter<AdminFilter>();
    }

    private static IResult Invalid(string error) => Results.BadRequest(new { error });

    /// <summary>Construit l'option de l'étape en cours, ou dit ce qui ne va pas.</summary>
    private static (TripOption? Option, string? Error) Build(Trip trip, NewOption body, int authorId, DateOnly today)
    {
        var note = string.IsNullOrWhiteSpace(body.Note) ? null : body.Note.Trim();
        var label = body.Label?.Trim() ?? "";
        if (label.Length > 80 || note?.Length > 200)
        {
            return (null, "Libellé : 80 caractères au plus, note : 200.");
        }

        var option = new TripOption { TripId = trip.Id, Stage = trip.Stage, Label = label, CreatedById = authorId, Note = note };

        switch (trip.Stage)
        {
            case TripStage.Dates:
                if (body.WeekStart is not { } week || week.DayOfWeek != DayOfWeek.Saturday || week < today)
                {
                    return (null, "Une semaine à venir, qui commence un samedi.");
                }

                option.WeekStart = week;
                option.Label = label.Length > 0 ? label : Fr.Week(week);
                break;

            case TripStage.Budget:
                if (body.Amount is not (> 0 and <= MaxAmount))
                {
                    return (null, "Un budget en euros par personne.");
                }

                option.Amount = body.Amount;
                option.Label = label.Length > 0 ? label : $"{body.Amount} € par personne";
                break;

            case TripStage.Destination:
            case TripStage.Lodging:
                if (label.Length == 0) return (null, "Il faut un nom.");
                if (body.Amount is < 0 or > MaxAmount) return (null, "Un montant en euros.");
                option.Amount = body.Amount;
                break;
        }

        if (trip.Stage == TripStage.Lodging && !string.IsNullOrWhiteSpace(body.Url))
        {
            if (!TripRules.IsHttpsUrl(body.Url.Trim())) return (null, "Un lien en https, de 300 caractères au plus.");
            option.Url = body.Url.Trim();
        }

        return (option, null);
    }

    private static async Task<IResult> AddOption(int id, NewOption body, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        if (trip is null) return Results.NotFound();
        if (trip.Status != TripStatus.Planning) return TripEndpoints.Closed();
        if (!TripRules.HasOptions(trip.Stage))
        {
            return Results.Conflict(new { error = "Cette étape n'a pas d'options." });
        }

        var me = MemberFilter.Current(http).Id;
        if (!trip.Members.Any(m => m.MemberId == me && m.Going)) return TripEndpoints.NotGoing();

        var (option, error) = Build(trip, body, me, clock.Today);
        if (option is null) return Invalid(error!);

        var inStage = trip.Options.Where(o => o.Stage == trip.Stage).ToList();
        if (inStage.Count >= TripRules.MaxOptionsPerStage)
        {
            return Invalid($"{TripRules.MaxOptionsPerStage} options au plus par étape.");
        }

        if (option.WeekStart is { } week && inStage.Any(o => o.WeekStart == week))
        {
            return Results.Conflict(new { error = "Cette semaine est déjà proposée." });
        }

        trip.Options.Add(option);
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    private static async Task<IResult> Vote(int id, int optionId, VoteBody body, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        var option = trip?.Options.FirstOrDefault(o => o.Id == optionId);
        if (trip is null || option is null) return Results.NotFound();
        if (trip.Status != TripStatus.Planning || option.Stage != trip.Stage) return TripEndpoints.Closed();

        var me = MemberFilter.Current(http).Id;
        if (!trip.Members.Any(m => m.MemberId == me && m.Going)) return TripEndpoints.NotGoing();

        var vote = option.Votes.FirstOrDefault(v => v.MemberId == me);
        if (body.Approve && vote is null)
        {
            option.Votes.Add(new TripVote { MemberId = me });
        }
        else if (!body.Approve && vote is not null)
        {
            option.Votes.Remove(vote);
            db.TripVotes.Remove(vote);
        }

        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    private static async Task<IResult> DeleteOption(int id, int optionId, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        var option = trip?.Options.FirstOrDefault(o => o.Id == optionId);
        if (trip is null || option is null) return Results.NotFound();

        var me = MemberFilter.Current(http);
        if (!me.IsAdmin && option.CreatedById != me.Id) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (trip.Status != TripStatus.Planning || option.Stage != trip.Stage) return TripEndpoints.Closed();

        trip.Options.Remove(option);
        db.TripOptions.Remove(option);
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    /// <summary>Retient une option, écrit la décision sur le voyage et ouvre l'étape suivante.</summary>
    private static async Task<IResult> Close(int id, CloseStage? body, HttpContext http, FapDb db, Clock clock, Notifier notifier)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        if (trip is null) return Results.NotFound();
        if (trip.Status != TripStatus.Planning) return TripEndpoints.Closed();

        var stage = trip.Stage;
        string decision;

        if (TripRules.HasOptions(stage))
        {
            var inStage = trip.Options.Where(o => o.Stage == stage).ToList();
            var going = trip.Members.Where(m => m.Going).Select(m => m.MemberId).ToList();
            var chosen = body?.OptionId is { } optionId ? inStage.FirstOrDefault(o => o.Id == optionId) : TripRules.MostApproved(inStage, going);
            if (chosen is null)
            {
                return Invalid(body?.OptionId is null ? "Aucune option à retenir." : "Cette option n'est pas de l'étape en cours.");
            }

            decision = Decide(trip, chosen);
        }
        else
        {
            decision = stage == TripStage.Transport ? "Le transport est réglé." : "Tout est prêt, bon voyage !";
        }

        if (stage == TripStage.Checklist)
        {
            trip.Status = TripStatus.Ready;
        }
        else
        {
            trip.Stage = stage + 1;
            trip.StageOpenedAtUtc = clock.UtcNow;
        }

        await db.SaveChangesAsync();

        var actor = MemberFilter.Current(http).Id;
        await notifier.NotifyAsync(
            trip.Members.Where(m => m.Going && m.MemberId != actor).Select(m => m.MemberId),
            new PushMessage($"{trip.Title} : c'est décidé", decision, $"/voyages/{trip.Id}"));

        return await TripEndpoints.Updated(trip, db, clock);
    }

    /// <summary>Écrit la décision de l'étape sur le voyage et la dit en une phrase.</summary>
    private static string Decide(Trip trip, TripOption option)
    {
        switch (option.Stage)
        {
            case TripStage.Dates:
                trip.WeekStart = option.WeekStart;
                return $"Dates : {Fr.Week(option.WeekStart!.Value)}.";
            case TripStage.Budget:
                trip.BudgetPerPerson = option.Amount;
                return $"Budget : {option.Amount} € par personne.";
            case TripStage.Destination:
                trip.Destination = option.Label;
                return $"Destination : {option.Label}.";
            default:
                trip.ChosenLodgingId = option.Id;
                return $"Logement : {option.Label}.";
        }
    }
}
