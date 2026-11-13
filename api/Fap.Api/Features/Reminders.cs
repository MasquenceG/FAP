using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Relance les membres qui n'ont pas répondu à un sondage. Une relance par jour et par membre, au plus.</summary>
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

        var members = await db.Members.ToListAsync();
        var memberIds = members.Select(m => m.Id).ToList();
        var reminded = 0;

        foreach (var member in members.Where(m => m.LastRemindedOn is null || m.LastRemindedOn < today))
        {
            var pending = polls.Where(p => PollRules.Missing(p, memberIds).Contains(member.Id)).ToList();
            if (pending.Count == 0) continue;

            var message = pending.Count == 1
                ? new PushMessage("On t'attend", $"Tu n'as pas répondu au sondage « {pending[0].Title} ».", $"/sondages/{pending[0].Id}")
                : new PushMessage("On t'attend", $"Tu as {pending.Count} sondages sans réponse.", "/");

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
