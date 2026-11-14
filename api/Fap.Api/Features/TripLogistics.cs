using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

public record NewCar(int Seats);

public record SeatBody(bool In);

public record TaskBody(string? Label, int? AssigneeId, DateOnly? DueDate, bool Done);

/// <summary>Le transport (voitures et places) et la checklist, disponibles à toutes les étapes d'un voyage en cours.</summary>
public static class TripLogisticsEndpoints
{
    public static void MapTripLogistics(this RouteGroupBuilder api)
    {
        api.MapPost("/trips/{id:int}/cars", AddCar);
        api.MapDelete("/trips/{id:int}/cars/{carId:int}", DeleteCar);
        api.MapPut("/trips/{id:int}/cars/{carId:int}/seat", Seat);

        api.MapPost("/trips/{id:int}/tasks", AddTask);
        api.MapPut("/trips/{id:int}/tasks/{taskId:int}", PutTask);
        api.MapDelete("/trips/{id:int}/tasks/{taskId:int}", DeleteTask);
    }

    private static Task<Trip?> Load(int id, FapDb db) => db.Trips.WithAll().FirstOrDefaultAsync(t => t.Id == id);

    private static async Task<IResult> AddCar(int id, NewCar body, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await Load(id, db);
        if (trip is null) return Results.NotFound();
        if (!TripEndpoints.IsActive(trip)) return TripEndpoints.Closed();

        var me = MemberFilter.Current(http).Id;
        var mine = trip.Members.FirstOrDefault(m => m.MemberId == me);
        if (mine is not { Going: true }) return TripEndpoints.NotGoing();

        if (body.Seats is < 1 or > TripRules.MaxSeats || body.Seats < mine.GuestCount)
        {
            return Results.BadRequest(new { error = $"Entre 1 et {TripRules.MaxSeats} places, de quoi caser tes invités." });
        }

        if (trip.Cars.Any(c => c.DriverId == me))
        {
            return Results.Conflict(new { error = "Tu conduis déjà une voiture." });
        }

        if (trip.Cars.Any(c => c.Passengers.Any(s => s.MemberId == me)))
        {
            return Results.Conflict(new { error = "Tu es déjà passager : descends d'abord." });
        }

        trip.Cars.Add(new TripCar { DriverId = me, Seats = body.Seats });
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    private static async Task<IResult> DeleteCar(int id, int carId, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await Load(id, db);
        var car = trip?.Cars.FirstOrDefault(c => c.Id == carId);
        if (trip is null || car is null) return Results.NotFound();

        var me = MemberFilter.Current(http);
        if (!me.IsAdmin && car.DriverId != me.Id) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (!TripEndpoints.IsActive(trip)) return TripEndpoints.Closed();

        trip.Cars.Remove(car);
        db.TripCars.Remove(car);
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    /// <summary>
    /// Je monte ou je descends. Un passager occupe sa place et celles de ses invités. Monter dans une autre
    /// voiture fait descendre de la première, mais seulement si la nouvelle a la place.
    /// </summary>
    private static async Task<IResult> Seat(int id, int carId, SeatBody body, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await Load(id, db);
        var car = trip?.Cars.FirstOrDefault(c => c.Id == carId);
        if (trip is null || car is null) return Results.NotFound();
        if (!TripEndpoints.IsActive(trip)) return TripEndpoints.Closed();

        var me = MemberFilter.Current(http).Id;
        var mine = trip.Members.FirstOrDefault(m => m.MemberId == me);
        var current = car.Passengers.FirstOrDefault(s => s.MemberId == me);

        if (!body.In)
        {
            if (current is not null)
            {
                car.Passengers.Remove(current);
                db.TripSeats.Remove(current);
                await db.SaveChangesAsync();
            }

            return await TripEndpoints.Updated(trip, db, clock);
        }

        if (mine is not { Going: true }) return TripEndpoints.NotGoing();
        if (trip.Cars.Any(c => c.DriverId == me))
        {
            return Results.Conflict(new { error = "Tu conduis : tu ne montes pas dans une autre voiture." });
        }

        if (current is null)
        {
            var left = car.Seats - TripRules.SeatsTaken(car, trip.Members);
            if (left < 1 + mine.GuestCount)
            {
                return Results.Conflict(new { error = "Il n'y a plus assez de places dans cette voiture." });
            }

            foreach (var other in trip.Cars.Where(c => c.Id != carId))
            {
                foreach (var seat in other.Passengers.Where(s => s.MemberId == me).ToList())
                {
                    other.Passengers.Remove(seat);
                    db.TripSeats.Remove(seat);
                }
            }

            car.Passengers.Add(new TripSeat { MemberId = me });
            await db.SaveChangesAsync();
        }

        return await TripEndpoints.Updated(trip, db, clock);
    }

    /// <summary>Valide libellé et attribution d'une tâche.</summary>
    private static async Task<string?> CheckTask(TaskBody body, FapDb db)
    {
        if (body.Label?.Trim() is not { Length: > 0 and <= 100 }) return "Il faut un libellé de 100 caractères au plus.";
        if (body.AssigneeId is { } assignee && !await db.Members.AnyAsync(m => m.Id == assignee)) return "Ce membre n'existe pas.";
        return null;
    }

    private static async Task<IResult> AddTask(int id, TaskBody body, FapDb db, Clock clock)
    {
        var trip = await Load(id, db);
        if (trip is null) return Results.NotFound();
        if (!TripEndpoints.IsActive(trip)) return TripEndpoints.Closed();
        if (await CheckTask(body, db) is { } error) return Results.BadRequest(new { error });

        trip.Tasks.Add(new TripTask { Label = body.Label!.Trim(), AssigneeId = body.AssigneeId, DueDate = body.DueDate, Done = body.Done });
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    /// <summary>Remplace la tâche : libellé, attribution, échéance et état.</summary>
    private static async Task<IResult> PutTask(int id, int taskId, TaskBody body, FapDb db, Clock clock)
    {
        var trip = await Load(id, db);
        var task = trip?.Tasks.FirstOrDefault(t => t.Id == taskId);
        if (trip is null || task is null) return Results.NotFound();
        if (!TripEndpoints.IsActive(trip)) return TripEndpoints.Closed();
        if (await CheckTask(body, db) is { } error) return Results.BadRequest(new { error });

        task.Label = body.Label!.Trim();
        task.AssigneeId = body.AssigneeId;
        task.DueDate = body.DueDate;
        task.Done = body.Done;
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }

    private static async Task<IResult> DeleteTask(int id, int taskId, HttpContext http, FapDb db, Clock clock)
    {
        var trip = await Load(id, db);
        var task = trip?.Tasks.FirstOrDefault(t => t.Id == taskId);
        if (trip is null || task is null) return Results.NotFound();

        var me = MemberFilter.Current(http);
        if (!me.IsAdmin && task.AssigneeId != me.Id) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (!TripEndpoints.IsActive(trip)) return TripEndpoints.Closed();

        trip.Tasks.Remove(task);
        db.TripTasks.Remove(task);
        await db.SaveChangesAsync();
        return await TripEndpoints.Updated(trip, db, clock);
    }
}
