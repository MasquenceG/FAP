using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Règles d'un voyage, sans accès à la base.</summary>
public static class TripRules
{
    /// <summary>Un voyage se fait à partir de 4 membres.</summary>
    public const int MinMembers = WeekRules.MinMembers;

    public const int MaxGuests = 9;
    public const int MaxOptionsPerStage = 20;
    public const int MaxSeats = 8;

    /// <summary>Les étapes qui passent par des options et un vote d'approbation.</summary>
    public static bool HasOptions(TripStage stage) => stage <= TripStage.Lodging;

    /// <summary>Ceux qui partent, invités compris : les invités d'un membre qui se retire ne comptent plus.</summary>
    public static int People(IEnumerable<TripMember> members) => members.Where(m => m.Going).Sum(m => 1 + m.GuestCount);

    /// <summary>Prix total divisé par ceux qui partent, arrondi à l'euro supérieur pour que le compte y soit.</summary>
    public static int? PricePerPerson(int? total, int people) =>
        total is { } amount && people > 0 ? (int)Math.Ceiling(amount / (double)people) : null;

    /// <summary>Les votes qui comptent sont ceux des membres qui partent.</summary>
    public static IReadOnlyList<int> ApprovedBy(TripOption option, IReadOnlyCollection<int> goingIds) =>
        option.Votes.Select(v => v.MemberId).Where(goingIds.Contains).Order().ToList();

    /// <summary>L'option la plus approuvée ; à égalité, la plus ancienne. Rien si aucune option.</summary>
    public static TripOption? MostApproved(IEnumerable<TripOption> options, IReadOnlyCollection<int> goingIds) => options
        .OrderByDescending(o => ApprovedBy(o, goingIds).Count)
        .ThenBy(o => o.Id)
        .FirstOrDefault();

    /// <summary>Places prises dans une voiture : les invités du conducteur, puis chaque passager avec les siens.</summary>
    public static int SeatsTaken(TripCar car, IReadOnlyCollection<TripMember> members)
    {
        int Guests(int memberId) => members.FirstOrDefault(m => m.MemberId == memberId)?.GuestCount ?? 0;
        return Guests(car.DriverId) + car.Passengers.Sum(p => 1 + Guests(p.MemberId));
    }

    public static bool IsHttpsUrl(string? url) =>
        url is { Length: <= 300 } && Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps;

    /// <summary>« les dates », « le budget » : l'étape dans une phrase.</summary>
    public static string StageLabel(TripStage stage) => stage switch
    {
        TripStage.Dates => "les dates",
        TripStage.Budget => "le budget",
        TripStage.Destination => "la destination",
        TripStage.Lodging => "le logement",
        TripStage.Transport => "le transport",
        _ => "la checklist",
    };
}

public record TripMemberDto(int MemberId, bool Going, int GuestCount, SkiLevel? SkiLevel, bool NeedsRental, bool NeedsPass);

public record TripOptionDto(
    int Id,
    TripStage Stage,
    string Label,
    int CreatedById,
    DateOnly? WeekStart,
    int? Amount,
    string? Url,
    string? Note,
    IReadOnlyList<int> ApprovedBy,
    int? PricePerPerson);

public record TripCarDto(int Id, int DriverId, int Seats, IReadOnlyList<int> PassengerIds, int SeatsTaken, int SeatsLeft);

public record TripTaskDto(int Id, string Label, int? AssigneeId, DateOnly? DueDate, bool Done);

public record TripDto(
    int Id,
    string Title,
    TripKind Kind,
    TripStatus Status,
    TripStage Stage,
    DateTime CreatedAtUtc,
    DateOnly? WeekStart,
    int? BudgetPerPerson,
    string? Destination,
    int? ChosenLodgingId,
    int? FinalCost,
    string? AlbumUrl,
    int? DaysLeft,
    bool BelowMinimum,
    int PeopleCount,
    IReadOnlyList<TripMemberDto> Members,
    IReadOnlyList<TripOptionDto> Options,
    IReadOnlyList<RankedWeek> SuggestedWeeks,
    IReadOnlyList<TripCarDto> Cars,
    IReadOnlyList<int> WithoutCarIds,
    IReadOnlyList<TripTaskDto> Tasks);

public record CreateTrip(string? Title, TripKind? Kind);

public record TripMeUpdate(bool Going, int GuestCount, SkiLevel? SkiLevel, bool NeedsRental, bool NeedsPass);

public record ArchiveTrip(int? FinalCost, string? AlbumUrl);

public static class TripEndpoints
{
    private const int SuggestedWeekCount = 26;

    public static void MapTrips(this RouteGroupBuilder api)
    {
        api.MapGet("/trips", List);
        api.MapPost("/trips", Create).AddEndpointFilter<AdminFilter>();
        api.MapGet("/trips/{id:int}", Get);
        api.MapPut("/trips/{id:int}/me", PutMe);
        api.MapPost("/trips/{id:int}/cancel", Cancel).AddEndpointFilter<AdminFilter>();
        api.MapPost("/trips/{id:int}/archive", Archive).AddEndpointFilter<AdminFilter>();

        api.MapTripStages();
        api.MapTripLogistics();
    }

    internal static IQueryable<Trip> WithAll(this IQueryable<Trip> trips) => trips
        .Include(t => t.Members)
        .Include(t => t.Options).ThenInclude(o => o.Votes)
        .Include(t => t.Cars).ThenInclude(c => c.Passengers)
        .Include(t => t.Tasks)
        .AsSplitQuery();

    /// <summary>Un voyage qu'on peut encore faire évoluer : ni archivé, ni annulé.</summary>
    internal static bool IsActive(Trip trip) => trip.Status is TripStatus.Planning or TripStatus.Ready;

    internal static IResult Closed() => Results.Conflict(new { error = "Ce voyage est clos." });

    internal static IResult NotGoing() => Results.Conflict(new { error = "Tu ne pars pas à ce voyage." });

    internal static async Task<IResult> Updated(Trip trip, FapDb db, Clock clock) =>
        Results.Ok((await ToDtos([trip], db, clock)).Single());

    /// <summary>Les voyages en cours, puis les archives. Les voyages annulés ne s'affichent plus.</summary>
    private static async Task<IEnumerable<TripDto>> List(FapDb db, Clock clock)
    {
        var trips = await db.Trips.AsNoTracking().WithAll().Where(t => t.Status != TripStatus.Cancelled).ToListAsync();
        var current = trips.Where(t => t.Status != TripStatus.Done).OrderByDescending(t => t.Id);
        var archived = trips.Where(t => t.Status == TripStatus.Done).OrderByDescending(t => t.WeekStart).ThenByDescending(t => t.Id);
        return await ToDtos(current.Concat(archived).ToList(), db, clock);
    }

    private static async Task<IResult> Get(int id, FapDb db, Clock clock)
    {
        var trip = await db.Trips.AsNoTracking().WithAll().FirstOrDefaultAsync(t => t.Id == id);
        return trip is null ? Results.NotFound() : Results.Ok((await ToDtos([trip], db, clock)).Single());
    }

    private static async Task<IResult> Create(CreateTrip body, HttpContext http, FapDb db, Clock clock, Notifier notifier)
    {
        var title = body.Title?.Trim();
        if (title is not { Length: > 0 and <= 60 } || body.Kind is null)
        {
            return Results.BadRequest(new { error = "Il faut un titre de 60 caractères au plus, et été ou ski." });
        }

        var creator = MemberFilter.Current(http);
        var memberIds = await PollEndpoints.MemberIds(db);
        var now = clock.UtcNow;
        var trip = new Trip
        {
            Title = title,
            Kind = body.Kind.Value,
            Status = TripStatus.Planning,
            Stage = TripStage.Dates,
            CreatedAtUtc = now,
            StageOpenedAtUtc = now,
            Members = memberIds.Select(id => new TripMember { MemberId = id, Going = true }).ToList(),
        };
        db.Trips.Add(trip);
        await db.SaveChangesAsync();

        await notifier.NotifyAsync(
            memberIds.Where(id => id != creator.Id),
            new PushMessage(
                $"Nouveau voyage : {trip.Title}",
                $"{creator.Name} lance l'organisation. Première étape : les dates.",
                $"/voyages/{trip.Id}"));

        var dto = (await ToDtos([trip], db, clock)).Single();
        return Results.Created($"/api/trips/{trip.Id}", dto);
    }

    private static async Task<IResult> PutMe(int id, TripMeUpdate body, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        if (trip is null) return Results.NotFound();
        if (!IsActive(trip)) return Closed();

        if (body.GuestCount is < 0 or > TripRules.MaxGuests)
        {
            return Results.BadRequest(new { error = $"Entre 0 et {TripRules.MaxGuests} invités." });
        }

        var me = MemberFilter.Current(http).Id;
        var line = trip.Members.FirstOrDefault(m => m.MemberId == me);
        if (line is null)
        {
            line = new TripMember { TripId = id, MemberId = me };
            trip.Members.Add(line);
        }

        line.Going = body.Going;
        line.GuestCount = body.GuestCount;

        // Le niveau, la location et le forfait n'ont de sens qu'au ski.
        var ski = trip.Kind == TripKind.Ski;
        line.SkiLevel = ski ? body.SkiLevel : null;
        line.NeedsRental = ski && body.NeedsRental;
        line.NeedsPass = ski && body.NeedsPass;

        // Qui ne part pas ne prend plus de place en voiture, et ne conduit plus.
        if (!body.Going)
        {
            foreach (var car in trip.Cars.Where(c => c.DriverId == me).ToList())
            {
                db.TripCars.Remove(car);
                trip.Cars.Remove(car);
            }

            foreach (var car in trip.Cars)
            {
                foreach (var seat in car.Passengers.Where(s => s.MemberId == me).ToList())
                {
                    db.TripSeats.Remove(seat);
                    car.Passengers.Remove(seat);
                }
            }
        }

        await db.SaveChangesAsync();
        return await Updated(trip, db, clock);
    }

    private static async Task<IResult> Cancel(int id, FapDb db, Clock clock)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        if (trip is null) return Results.NotFound();
        if (!IsActive(trip)) return Closed();

        trip.Status = TripStatus.Cancelled;
        await db.SaveChangesAsync();
        return await Updated(trip, db, clock);
    }

    /// <summary>Le voyage est fait : on garde le coût final et le lien de l'album.</summary>
    private static async Task<IResult> Archive(int id, ArchiveTrip body, FapDb db, Clock clock)
    {
        var trip = await db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);
        if (trip is null) return Results.NotFound();
        if (trip.Status != TripStatus.Ready)
        {
            return Results.Conflict(new { error = "On n'archive qu'un voyage prêt." });
        }

        var album = string.IsNullOrWhiteSpace(body.AlbumUrl) ? null : body.AlbumUrl.Trim();
        if (body.FinalCost is < 0 or > 1_000_000 || (album is not null && !TripRules.IsHttpsUrl(album)))
        {
            return Results.BadRequest(new { error = "Un coût en euros, et un lien d'album en https de 300 caractères au plus." });
        }

        trip.Status = TripStatus.Done;
        trip.FinalCost = body.FinalCost;
        trip.AlbumUrl = album;
        await db.SaveChangesAsync();
        return await Updated(trip, db, clock);
    }

    internal static async Task<List<TripDto>> ToDtos(IReadOnlyList<Trip> trips, FapDb db, Clock clock)
    {
        if (trips.Count == 0) return [];

        var memberIds = await PollEndpoints.MemberIds(db);
        var today = clock.Today;

        // Les semaines suggérées ne servent qu'à l'étape des dates : inutile de les calculer ailleurs.
        var needsWeeks = trips.Any(t => t.Status == TripStatus.Planning && t.Stage == TripStage.Dates);
        var weeks = WeekRules.Upcoming(today, SuggestedWeekCount);
        var (first, last) = (weeks[0], weeks[^1]);
        var declared = needsWeeks
            ? await db.WeekAvailabilities.AsNoTracking().Where(w => w.WeekStart >= first && w.WeekStart <= last).ToListAsync()
            : [];

        return trips.Select(trip => ToDto(trip, memberIds, declared, weeks, today)).ToList();
    }

    private static TripDto ToDto(Trip trip, List<int> memberIds, List<WeekAvailability> declared, List<DateOnly> weeks, DateOnly today)
    {
        var going = trip.Members.Where(m => m.Going).Select(m => m.MemberId).Order().ToList();
        var people = TripRules.People(trip.Members);

        var suggested = trip.Status == TripStatus.Planning && trip.Stage == TripStage.Dates
            ? WeekRules.Rank(going, declared, weeks)
            : [];

        var seated = trip.Cars.SelectMany(c => c.Passengers).Select(s => s.MemberId).ToHashSet();
        var drivers = trip.Cars.Select(c => c.DriverId).ToHashSet();

        return new TripDto(
            trip.Id,
            trip.Title,
            trip.Kind,
            trip.Status,
            trip.Stage,
            DateTime.SpecifyKind(trip.CreatedAtUtc, DateTimeKind.Utc),
            trip.WeekStart,
            trip.BudgetPerPerson,
            trip.Destination,
            trip.ChosenLodgingId,
            trip.FinalCost,
            trip.AlbumUrl,
            trip.WeekStart is { } start ? start.DayNumber - today.DayNumber : null,
            going.Count < TripRules.MinMembers,
            people,
            memberIds
                .Select(id => trip.Members.FirstOrDefault(m => m.MemberId == id))
                .OfType<TripMember>()
                .Select(m => new TripMemberDto(m.MemberId, m.Going, m.GuestCount, m.SkiLevel, m.NeedsRental, m.NeedsPass))
                .ToList(),
            trip.Options.OrderBy(o => o.Id)
                .Select(o => new TripOptionDto(
                    o.Id,
                    o.Stage,
                    o.Label,
                    o.CreatedById,
                    o.WeekStart,
                    o.Amount,
                    o.Url,
                    o.Note,
                    TripRules.ApprovedBy(o, going),
                    o.Stage == TripStage.Lodging ? TripRules.PricePerPerson(o.Amount, people) : null))
                .ToList(),
            suggested,
            trip.Cars.OrderBy(c => c.Id)
                .Select(c =>
                {
                    var taken = TripRules.SeatsTaken(c, trip.Members);
                    return new TripCarDto(c.Id, c.DriverId, c.Seats, c.Passengers.Select(p => p.MemberId).Order().ToList(), taken, c.Seats - taken);
                })
                .ToList(),
            going.Where(id => !seated.Contains(id) && !drivers.Contains(id)).ToList(),
            trip.Tasks.OrderBy(t => t.Id).Select(t => new TripTaskDto(t.Id, t.Label, t.AssigneeId, t.DueDate, t.Done)).ToList());
    }
}
