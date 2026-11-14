using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Relance les membres qui n'ont pas répondu à un sondage ou voté à l'étape d'un voyage. Une relance par jour et par membre, au plus.</summary>
public class Reminders(FapDb db, Notifier notifier, Clock clock)
{
    /// <returns>Le nombre de membres relancés.</returns>
    public async Task<int> RunAsync()
    {
        var today = clock.Today;
        var polls = await db.Polls.AsNoTracking()
            .Include(p => p.Slots).ThenInclude(s => s.Votes)
            .Where(p => p.Status == PollStatus.Open && p.Slots.Any(s => s.Date >= today))
            .ToListAsync();

        // Le jour de sa création, un sondage a déjà été annoncé : on ne relance qu'à partir du lendemain.
        polls = polls.Where(p => Clock.ParisDate(p.CreatedAtUtc) < today).ToList();

        // Un voyage en cours est en retard pour ceux qui partent et n'ont rien approuvé à l'étape, alors qu'il y a
        // de quoi voter. Le jour où l'étape s'ouvre, elle vient d'être annoncée : pas de relance.
        var trips = (await db.Trips.AsNoTracking().WithAll()
                .Where(t => t.Status == TripStatus.Planning && t.Stage <= TripStage.Lodging)
                .ToListAsync())
            .Where(t => Clock.ParisDate(t.StageOpenedAtUtc) < today)
            .Select(t => (Trip: t, Options: t.Options.Where(o => o.Stage == t.Stage).ToList()))
            .Where(x => x.Options.Count > 0)
            .ToList();

        var members = await db.Members.ToListAsync();
        var memberIds = members.Select(m => m.Id).ToList();
        var reminded = 0;

        foreach (var member in members.Where(m => m.LastRemindedOn is null || m.LastRemindedOn < today))
        {
            var pending = polls.Where(p => PollRules.Missing(p, memberIds).Contains(member.Id)).ToList();
            var late = trips
                .Where(x => x.Trip.Members.Any(m => m.MemberId == member.Id && m.Going)
                    && x.Options.All(o => o.Votes.All(v => v.MemberId != member.Id)))
                .Select(x => x.Trip)
                .ToList();
            var total = pending.Count + late.Count;
            if (total == 0) continue;

            var message = total > 1
                ? new PushMessage("On t'attend", pending.Count == total ? $"Tu as {total} sondages sans réponse." : $"Tu as {total} choses en attente.", "/")
                : pending.Count == 1
                    ? new PushMessage("On t'attend", $"Tu n'as pas répondu au sondage « {pending[0].Title} ».", $"/sondages/{pending[0].Id}")
                    : new PushMessage("On t'attend", $"Tu n'as rien approuvé pour {TripRules.StageLabel(late[0].Stage)} de « {late[0].Title} ».", $"/voyages/{late[0].Id}");

            member.LastRemindedOn = today;
            await db.SaveChangesAsync();
            await notifier.NotifyAsync([member.Id], message);
            reminded++;
        }
        return reminded;
    }
}

/// <summary>Déclenche les relances en fin de journée, heure de Paris.</summary>
public class ReminderWorker(IServiceScopeFactory scopes, Clock clock, ILogger<ReminderWorker> logger) : BackgroundService
{
    private const int ReminderHour = 18;
    private static readonly TimeSpan Period = TimeSpan.FromMinutes(15);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Period);
        do
        {
            if (clock.ParisNow.Hour < ReminderHour) continue;

            try
            {
                using var scope = scopes.CreateScope();
                var reminded = await scope.ServiceProvider.GetRequiredService<Reminders>().RunAsync();
                if (reminded > 0) logger.LogInformation("{Count} membre(s) relancé(s)", reminded);
            }
            catch (Exception error)
            {
                logger.LogError(error, "Les relances ont échoué");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
