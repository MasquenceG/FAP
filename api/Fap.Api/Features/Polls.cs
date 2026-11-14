using System.Security.Cryptography;
using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Règles de verrouillage d'un sondage de date.</summary>
public static class PollRules
{
    /// <summary>Une soirée se fait à partir de 3 membres (les invités ne comptent pas).</summary>
    public const int MinAttendees = 3;

    /// <summary>Présents sur un créneau : les « oui » et les « si besoin ».</summary>
    public static int Attendees(PollSlot slot) => slot.Votes.Count(v => v.Answer != VoteAnswer.No);

    public static bool CanLock(PollSlot slot) => Attendees(slot) >= MinAttendees;

    /// <summary>Le meilleur créneau : le plus de « oui », puis le plus de « si besoin », puis le plus proche.</summary>
    public static PollSlot Best(Poll poll) => poll.Slots
        .OrderByDescending(s => s.Votes.Count(v => v.Answer == VoteAnswer.Yes))
        .ThenByDescending(s => s.Votes.Count(v => v.Answer == VoteAnswer.Maybe))
        .ThenBy(s => s.Date)
        .ThenBy(s => s.Part)
        .First();

    /// <summary>Membres qui n'ont pas encore répondu à tous les créneaux.</summary>
    public static List<int> Missing(Poll poll, IEnumerable<int> memberIds) => memberIds
        .Where(id => poll.Slots.Any(s => s.Votes.All(v => v.MemberId != id)))
        .ToList();

    /// <summary>Dès que tout le monde a répondu, le meilleur créneau est retenu s'il réunit assez de monde.</summary>
    public static void TryAutoLock(Poll poll, IEnumerable<int> memberIds)
    {
        if (poll.Status != PollStatus.Open || Missing(poll, memberIds).Count > 0)
        {
            return;
        }

        var best = Best(poll);
        if (CanLock(best))
        {
            Lock(poll, best);
        }
    }

    public static void Lock(Poll poll, PollSlot slot)
    {
        poll.Status = PollStatus.Locked;
        poll.LockedSlotId = slot.Id;
    }
}

public record SlotRef(DateOnly Date, DayPart Part);

public record CreatePoll(string? Title, List<SlotRef>? Slots);

public record VoteItem(int SlotId, VoteAnswer? Answer);

public record VotesUpdate(List<VoteItem>? Votes);

public record LockPoll(int SlotId);

public record VoteDto(int MemberId, VoteAnswer Answer);

public record PollSlotDto(int Id, DateOnly Date, DayPart Part, IReadOnlyList<VoteDto> Votes, Availability MyAvailability);

public record PollDto(
    int Id,
    string Title,
    PollStatus Status,
    int CreatedById,
    int? LockedSlotId,
    IReadOnlyList<PollSlotDto> Slots,
    IReadOnlyList<int> MissingMemberIds,
    bool CanManage,
    DateTime CreatedAtUtc,
    string ShareUrl,
    int? HostId,
    int? SuggestedHostId,
    IReadOnlyList<GuestDto> Guests,
    IReadOnlyList<ItemDto> Items);

public static class PollEndpoints
{
    private const int MaxSlots = 8;

    public static void MapPolls(this RouteGroupBuilder api)
    {
        api.MapGet("/polls", List);
        api.MapPost("/polls", Create);
        api.MapGet("/polls/{id:int}", Get);
        api.MapPut("/polls/{id:int}/votes", Vote);
        api.MapPost("/polls/{id:int}/lock", LockManually);
        api.MapDelete("/polls/{id:int}", Cancel);
    }

    internal static IQueryable<Poll> WithVotes(this IQueryable<Poll> polls) =>
        polls.Include(p => p.Slots).ThenInclude(s => s.Votes);

    private static string NewShareToken() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(12));

    /// <summary>Donne un lien de partage aux sondages créés avant que la fonction existe.</summary>
    public static async Task EnsureShareTokensAsync(FapDb db)
    {
        foreach (var poll in await db.Polls.Where(p => p.ShareToken == "").ToListAsync())
        {
            poll.ShareToken = NewShareToken();
        }

        await db.SaveChangesAsync();
    }

    private static Task NotifyLockedAsync(Poll poll, int actorId, IEnumerable<int> memberIds, Notifier notifier)
    {
        var slot = poll.Slots.Single(s => s.Id == poll.LockedSlotId);
        return notifier.NotifyAsync(
            memberIds.Where(id => id != actorId),
            new PushMessage($"C'est calé : {poll.Title}", Fr.Capitalize(Fr.Slot(slot.Date, slot.Part)), $"/sondages/{poll.Id}"));
    }

    /// <summary>Les sondages en cours et les dates calées à venir, du plus proche au plus lointain.</summary>
    private static async Task<IEnumerable<PollDto>> List(HttpContext http, FapDb db, Clock clock)
    {
        var today = clock.Today;
        var polls = await db.Polls.AsNoTracking().WithVotes()
            .Where(p => p.Status != PollStatus.Cancelled && p.Slots.Any(s => s.Date >= today))
            .ToListAsync();

        var upcoming = polls
            .Where(p => p.Status == PollStatus.Open || p.Slots.Single(s => s.Id == p.LockedSlotId).Date >= today)
            .OrderBy(p => p.Status == PollStatus.Locked
                ? p.Slots.Single(s => s.Id == p.LockedSlotId).Date
                : p.Slots.Min(s => s.Date))
            .ToList();

        return await ToDtos(upcoming, http, db, clock);
    }

    private static async Task<IResult> Get(int id, HttpContext http, FapDb db, Clock clock)
    {
        var poll = await db.Polls.AsNoTracking().WithVotes().FirstOrDefaultAsync(p => p.Id == id);
        return poll is null ? Results.NotFound() : Results.Ok((await ToDtos([poll], http, db, clock)).Single());
    }

    private static async Task<IResult> Create(CreatePoll body, HttpContext http, FapDb db, Clock clock, Notifier notifier)
    {
        var title = body.Title?.Trim();
        var slots = body.Slots?.Distinct().ToList();
        var today = clock.Today;

        if (title is not { Length: > 0 and <= 60 })
        {
            return Results.BadRequest(new { error = "Il faut un titre de 60 caractères au plus." });
        }

        if (slots is not { Count: > 0 and <= MaxSlots } || slots.Any(s => s.Date < today || s.Date > today.AddYears(2)))
        {
            return Results.BadRequest(new { error = $"Il faut entre 1 et {MaxSlots} créneaux à venir." });
        }

        var creator = MemberFilter.Current(http);
        var poll = new Poll
        {
            Title = title,
            CreatedById = creator.Id,
            CreatedAtUtc = clock.UtcNow,
            Status = PollStatus.Open,
            ShareToken = NewShareToken(),
            Slots = slots.OrderBy(s => s.Date).ThenBy(s => s.Part)
                .Select(s => new PollSlot { Date = s.Date, Part = s.Part })
                .ToList(),
        };
        db.Polls.Add(poll);
        await db.SaveChangesAsync();

        await notifier.NotifyAsync(
            (await MemberIds(db)).Where(id => id != creator.Id),
            new PushMessage(
                $"Nouveau sondage : {poll.Title}",
                $"{creator.Name} propose {poll.Slots.Count} créneau{(poll.Slots.Count > 1 ? "x" : "")}. À toi de voter.",
                $"/sondages/{poll.Id}"));

        return Results.Created($"/api/polls/{poll.Id}", (await ToDtos([poll], http, db, clock)).Single());
    }

    private static async Task<IResult> Vote(int id, VotesUpdate body, HttpContext http, FapDb db, Clock clock, Notifier notifier)
    {
        var poll = await db.Polls.WithVotes().FirstOrDefaultAsync(p => p.Id == id);
        if (poll is null) return Results.NotFound();
        if (poll.Status != PollStatus.Open)
        {
            return Results.Conflict(new { error = "Ce sondage est clos." });
        }

        if (body.Votes is not { Count: > 0 } || body.Votes.Any(v => poll.Slots.All(s => s.Id != v.SlotId)))
        {
            return Results.BadRequest(new { error = "Créneaux inconnus dans ce sondage." });
        }

        var me = MemberFilter.Current(http).Id;
        foreach (var item in body.Votes)
        {
            var slot = poll.Slots.Single(s => s.Id == item.SlotId);
            var vote = slot.Votes.FirstOrDefault(v => v.MemberId == me);
            if (item.Answer is null)
            {
                if (vote is not null) slot.Votes.Remove(vote);
            }
            else if (vote is null)
            {
                slot.Votes.Add(new Vote { MemberId = me, Answer = item.Answer.Value });
            }
            else
            {
                vote.Answer = item.Answer.Value;
            }
        }

        var memberIds = await MemberIds(db);
        PollRules.TryAutoLock(poll, memberIds);
        await db.SaveChangesAsync();
        if (poll.Status == PollStatus.Locked)
        {
            await NotifyLockedAsync(poll, me, memberIds, notifier);
        }

        return Results.Ok((await ToDtos([poll], http, db, clock)).Single());
    }

    /// <summary>Le créateur ou l'admin peut caler une date sans attendre les retardataires.</summary>
    private static async Task<IResult> LockManually(int id, LockPoll body, HttpContext http, FapDb db, Clock clock, Notifier notifier)
    {
        var poll = await db.Polls.WithVotes().FirstOrDefaultAsync(p => p.Id == id);
        if (poll is null) return Results.NotFound();
        if (!CanManage(poll, MemberFilter.Current(http))) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (poll.Status != PollStatus.Open)
        {
            return Results.Conflict(new { error = "Ce sondage est clos." });
        }

        var slot = poll.Slots.FirstOrDefault(s => s.Id == body.SlotId);
        if (slot is null || !PollRules.CanLock(slot))
        {
            return Results.BadRequest(new { error = $"Il faut au moins {PollRules.MinAttendees} présents sur ce créneau." });
        }

        PollRules.Lock(poll, slot);
        await db.SaveChangesAsync();
        await NotifyLockedAsync(poll, MemberFilter.Current(http).Id, await MemberIds(db), notifier);
        return Results.Ok((await ToDtos([poll], http, db, clock)).Single());
    }

    private static async Task<IResult> Cancel(int id, HttpContext http, FapDb db)
    {
        var poll = await db.Polls.FirstOrDefaultAsync(p => p.Id == id);
        if (poll is null) return Results.NotFound();
        if (!CanManage(poll, MemberFilter.Current(http))) return Results.StatusCode(StatusCodes.Status403Forbidden);

        poll.Status = PollStatus.Cancelled;
        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    internal static Task<List<int>> MemberIds(FapDb db) => db.Members.OrderBy(m => m.Id).Select(m => m.Id).ToListAsync();

    internal static async Task<List<PollDto>> ToDtos(IReadOnlyList<Poll> polls, HttpContext http, FapDb db, Clock clock)
    {
        if (polls.Count == 0) return [];

        var me = MemberFilter.Current(http);
        var memberIds = await MemberIds(db);
        var dates = polls.SelectMany(p => p.Slots).Select(s => s.Date).ToList();
        var map = await AvailabilityMap.LoadAsync(db, dates.Min(), dates.Max());
        var soiree = await SoireeInfo.LoadAsync(db, polls.Where(p => p.Status == PollStatus.Locked).Select(p => p.Id).ToList());

        return polls.Select(poll => new PollDto(
            poll.Id,
            poll.Title,
            poll.Status,
            poll.CreatedById,
            poll.LockedSlotId,
            poll.Slots.OrderBy(s => s.Date).ThenBy(s => s.Part)
                .Select(s => new PollSlotDto(
                    s.Id,
                    s.Date,
                    s.Part,
                    s.Votes.OrderBy(v => v.MemberId).Select(v => new VoteDto(v.MemberId, v.Answer)).ToList(),
                    map.Of(me.Id, s.Date, s.Part)))
                .ToList(),
            PollRules.Missing(poll, memberIds),
            CanManage(poll, me),
            DateTime.SpecifyKind(poll.CreatedAtUtc, DateTimeKind.Utc),
            $"{http.Request.Scheme}://{http.Request.Host}/s/{poll.ShareToken}",
            poll.HostId,
            soiree.Suggested(poll, clock.Today),
            soiree.GuestsOf(poll.Id),
            soiree.ItemsOf(poll.Id))).ToList();
    }

    internal static bool CanManage(Poll poll, Member member) => member.IsAdmin || poll.CreatedById == member.Id;
}
