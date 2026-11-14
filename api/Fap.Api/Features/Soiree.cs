using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Qui reçoit : la règle de suggestion, sans accès à la base.</summary>
public static class HostRules
{
    /// <summary>
    /// Parmi les présents, celui qui a reçu le moins récemment. Quelqu'un qui n'a jamais reçu passe
    /// avant tout le monde ; à égalité, le plus petit identifiant.
    /// </summary>
    public static int? Suggest(IEnumerable<int> presentIds, IEnumerable<(DateOnly Date, int HostId)> pastHostings)
    {
        var lastHosted = pastHostings
            .GroupBy(h => h.HostId)
            .ToDictionary(g => g.Key, g => g.Max(h => h.Date));

        return presentIds
            .Distinct()
            .OrderBy(id => lastHosted.ContainsKey(id) ? 1 : 0)
            .ThenBy(id => lastHosted.GetValueOrDefault(id))
            .ThenBy(id => id)
            .Select(id => (int?)id)
            .FirstOrDefault();
    }
}

public record GuestDto(int MemberId, int Count);

public record ItemDto(int Id, string Label, int? MemberId, int CreatedById);

public record PlaceDto(int MemberId, string Name, string Address, int Beds, string Parking, string Notes);

public record PlaceUpdate(string? Name, string? Address, int? Beds, string? Parking, string? Notes);

public record HostUpdate(int? MemberId);

public record GuestsUpdate(int Count);

public record NewItem(string? Label);

public record ItemAssign(int? MemberId);

public record HistoryEventDto(
    int PollId,
    string Title,
    DateOnly Date,
    DayPart Part,
    int? HostId,
    IReadOnlyList<int> AttendeeIds,
    int GuestCount);

/// <summary>Ce qui entoure les soirées calées d'une liste de sondages : invités, lignes « qui amène quoi », historique des hôtes.</summary>
public sealed class SoireeInfo
{
    private static readonly SoireeInfo Empty = new([], [], []);

    private readonly List<EventGuest> _guests;
    private readonly List<EventItem> _items;
    private readonly List<(int PollId, int HostId, DateOnly Date)> _hostings;

    private SoireeInfo(List<EventGuest> guests, List<EventItem> items, List<(int, int, DateOnly)> hostings)
    {
        _guests = guests;
        _items = items;
        _hostings = hostings;
    }

    public static async Task<SoireeInfo> LoadAsync(FapDb db, IReadOnlyList<int> lockedPollIds)
    {
        if (lockedPollIds.Count == 0) return Empty;

        var guests = await db.EventGuests.AsNoTracking().Where(g => lockedPollIds.Contains(g.PollId)).ToListAsync();
        var items = await db.EventItems.AsNoTracking().Where(i => lockedPollIds.Contains(i.PollId)).OrderBy(i => i.Id).ToListAsync();
        var hostings = await (
            from p in db.Polls
            where p.Status == PollStatus.Locked && p.HostId != null
            join s in db.PollSlots on p.LockedSlotId equals (int?)s.Id
            select new { p.Id, HostId = p.HostId!.Value, s.Date }).ToListAsync();

        return new SoireeInfo(guests, items, hostings.Select(h => (h.Id, h.HostId, h.Date)).ToList());
    }

    public IReadOnlyList<GuestDto> GuestsOf(int pollId) => _guests
        .Where(g => g.PollId == pollId)
        .OrderBy(g => g.MemberId)
        .Select(g => new GuestDto(g.MemberId, g.Count))
        .ToList();

    public IReadOnlyList<ItemDto> ItemsOf(int pollId) => _items
        .Where(i => i.PollId == pollId)
        .Select(i => new ItemDto(i.Id, i.Label, i.MemberId, i.CreatedById))
        .ToList();

    /// <summary>Le tour de qui ? Seules les soirées passées des autres sondages comptent.</summary>
    public int? Suggested(Poll poll, DateOnly today)
    {
        if (poll.Status != PollStatus.Locked) return null;
        var slot = poll.Slots.Single(s => s.Id == poll.LockedSlotId);
        var present = slot.Votes.Where(v => v.Answer != VoteAnswer.No).Select(v => v.MemberId);
        var past = _hostings.Where(h => h.PollId != poll.Id && h.Date < today).Select(h => (h.Date, h.HostId));
        return HostRules.Suggest(present, past);
    }
}

public static class SoireeEndpoints
{
    private const int MaxItems = 50;
    private const int MaxBeds = 20;
    private const int MaxGuests = 9;

    public static void MapSoiree(this RouteGroupBuilder api)
    {
        api.MapGet("/places", ListPlaces);
        api.MapPut("/places/mine", PutPlace);
        api.MapDelete("/places/mine", DeletePlace);

        api.MapPut("/polls/{id:int}/host", SetHost);
        api.MapPut("/polls/{id:int}/guests", SetGuests);
        api.MapPost("/polls/{id:int}/items", AddItem);
        api.MapPut("/polls/{id:int}/items/{itemId:int}", AssignItem);
        api.MapDelete("/polls/{id:int}/items/{itemId:int}", DeleteItem);

        api.MapGet("/events/history", History);
    }

    private static async Task<IEnumerable<PlaceDto>> ListPlaces(FapDb db) =>
        (await db.Places.AsNoTracking().OrderBy(p => p.MemberId).ToListAsync()).Select(ToDto);

    private static PlaceDto ToDto(Place p) => new(p.MemberId, p.Name, p.Address, p.Beds, p.Parking, p.Notes);

    private static async Task<IResult> PutPlace(PlaceUpdate body, HttpContext http, FapDb db)
    {
        var name = body.Name?.Trim() ?? "";
        var address = body.Address?.Trim() ?? "";
        var parking = body.Parking?.Trim() ?? "";
        var notes = body.Notes?.Trim() ?? "";

        if (name is not { Length: > 0 and <= 60 })
        {
            return Results.BadRequest(new { error = "Il faut un nom de 60 caractères au plus." });
        }

        if (address.Length > 200 || parking.Length > 200 || notes.Length > 500)
        {
            return Results.BadRequest(new { error = "Adresse et parking : 200 caractères au plus, notes : 500." });
        }

        if (body.Beds is not (>= 0 and <= MaxBeds))
        {
            return Results.BadRequest(new { error = $"Les couchages vont de 0 à {MaxBeds}." });
        }

        var me = MemberFilter.Current(http).Id;
        var place = await db.Places.FirstOrDefaultAsync(p => p.MemberId == me);
        if (place is null)
        {
            place = new Place { MemberId = me, Name = name };
            db.Places.Add(place);
        }

        place.Name = name;
        place.Address = address;
        place.Beds = body.Beds.Value;
        place.Parking = parking;
        place.Notes = notes;
        await db.SaveChangesAsync();
        return Results.Ok(ToDto(place));
    }

    private static async Task<IResult> DeletePlace(HttpContext http, FapDb db)
    {
        var me = MemberFilter.Current(http).Id;
        await db.Places.Where(p => p.MemberId == me).ExecuteDeleteAsync();
        return Results.NoContent();
    }

    /// <summary>Une soirée est un sondage calé : sinon 404 s'il n'existe pas, 409 s'il n'est pas calé.</summary>
    private static async Task<(Poll? Poll, IResult? Failure)> FindSoireeAsync(int id, FapDb db)
    {
        var poll = await db.Polls.WithVotes().FirstOrDefaultAsync(p => p.Id == id);
        if (poll is null) return (null, Results.NotFound());
        if (poll.Status != PollStatus.Locked)
        {
            return (null, Results.Conflict(new { error = "La date n'est pas encore calée." }));
        }

        return (poll, null);
    }

    private static async Task<IResult> Updated(Poll poll, HttpContext http, FapDb db, Clock clock) =>
        Results.Ok((await PollEndpoints.ToDtos([poll], http, db, clock)).Single());

    private static async Task<IResult> SetHost(int id, HostUpdate body, HttpContext http, FapDb db, Clock clock)
    {
        var (poll, failure) = await FindSoireeAsync(id, db);
        if (poll is null) return failure!;

        if (body.MemberId is { } hostId && !await db.Members.AnyAsync(m => m.Id == hostId))
        {
            return Results.BadRequest(new { error = "Ce membre n'existe pas." });
        }

        poll.HostId = body.MemberId;
        await db.SaveChangesAsync();
        return await Updated(poll, http, db, clock);
    }

    private static async Task<IResult> SetGuests(int id, GuestsUpdate body, HttpContext http, FapDb db, Clock clock)
    {
        var (poll, failure) = await FindSoireeAsync(id, db);
        if (poll is null) return failure!;

        if (body.Count is < 0 or > MaxGuests)
        {
            return Results.BadRequest(new { error = $"Entre 0 et {MaxGuests} invités." });
        }

        var me = MemberFilter.Current(http).Id;
        var line = await db.EventGuests.FirstOrDefaultAsync(g => g.PollId == id && g.MemberId == me);
        if (body.Count == 0)
        {
            if (line is not null) db.EventGuests.Remove(line);
        }
        else if (line is null)
        {
            db.EventGuests.Add(new EventGuest { PollId = id, MemberId = me, Count = body.Count });
        }
        else
        {
            line.Count = body.Count;
        }

        await db.SaveChangesAsync();
        return await Updated(poll, http, db, clock);
    }

    private static async Task<IResult> AddItem(int id, NewItem body, HttpContext http, FapDb db, Clock clock)
    {
        var (poll, failure) = await FindSoireeAsync(id, db);
        if (poll is null) return failure!;

        var label = body.Label?.Trim();
        if (label is not { Length: > 0 and <= 80 })
        {
            return Results.BadRequest(new { error = "Il faut un libellé de 80 caractères au plus." });
        }

        if (await db.EventItems.CountAsync(i => i.PollId == id) >= MaxItems)
        {
            return Results.BadRequest(new { error = $"{MaxItems} lignes au plus par soirée." });
        }

        db.EventItems.Add(new EventItem { PollId = id, Label = label, CreatedById = MemberFilter.Current(http).Id });
        await db.SaveChangesAsync();
        return await Updated(poll, http, db, clock);
    }

    private static async Task<IResult> AssignItem(int id, int itemId, ItemAssign body, HttpContext http, FapDb db, Clock clock)
    {
        var (poll, failure) = await FindSoireeAsync(id, db);
        if (poll is null) return failure!;

        var item = await db.EventItems.FirstOrDefaultAsync(i => i.Id == itemId && i.PollId == id);
        if (item is null) return Results.NotFound();

        if (body.MemberId is { } memberId && !await db.Members.AnyAsync(m => m.Id == memberId))
        {
            return Results.BadRequest(new { error = "Ce membre n'existe pas." });
        }

        item.MemberId = body.MemberId;
        await db.SaveChangesAsync();
        return await Updated(poll, http, db, clock);
    }

    private static async Task<IResult> DeleteItem(int id, int itemId, HttpContext http, FapDb db, Clock clock)
    {
        var (poll, failure) = await FindSoireeAsync(id, db);
        if (poll is null) return failure!;

        var item = await db.EventItems.FirstOrDefaultAsync(i => i.Id == itemId && i.PollId == id);
        if (item is null) return Results.NotFound();

        var me = MemberFilter.Current(http);
        if (!me.IsAdmin && item.CreatedById != me.Id) return Results.StatusCode(StatusCodes.Status403Forbidden);

        db.EventItems.Remove(item);
        await db.SaveChangesAsync();
        return await Updated(poll, http, db, clock);
    }

    /// <summary>Les soirées calées dont la date est passée, de la plus récente à la plus ancienne.</summary>
    private static async Task<IEnumerable<HistoryEventDto>> History(FapDb db, Clock clock)
    {
        var today = clock.Today;
        var past = (await db.Polls.AsNoTracking().WithVotes().Where(p => p.Status == PollStatus.Locked).ToListAsync())
            .Select(p => (Poll: p, Slot: p.Slots.Single(s => s.Id == p.LockedSlotId)))
            .Where(x => x.Slot.Date < today)
            .OrderByDescending(x => x.Slot.Date)
            .ThenByDescending(x => x.Poll.Id)
            .ToList();

        var ids = past.Select(x => x.Poll.Id).ToList();
        var guests = await db.EventGuests.AsNoTracking().Where(g => ids.Contains(g.PollId)).ToListAsync();

        return past.Select(x => new HistoryEventDto(
            x.Poll.Id,
            x.Poll.Title,
            x.Slot.Date,
            x.Slot.Part,
            x.Poll.HostId,
            x.Slot.Votes.Where(v => v.Answer != VoteAnswer.No).Select(v => v.MemberId).Order().ToList(),
            guests.Where(g => g.PollId == x.Poll.Id).Sum(g => g.Count)));
    }
}
