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

/// <summary>
/// Prévient les autres, une semaine avant puis le jour même, de l'anniversaire d'un membre. Chaque rappel part une seule
/// fois (la date fêtée est gardée sur le membre). Distinct des relances de retardataires : il ne compte pas dans leur limite
/// d'une par jour.
/// </summary>
public class BirthdayReminders(FapDb db, Notifier notifier, Clock clock)
{
    private const int WeekAhead = 7;

    /// <returns>Le nombre de rappels envoyés.</returns>
    public async Task<int> RunAsync()
    {
        var today = clock.Today;
        var sent = 0;

        var celebrated = await db.Members.Where(m => m.BirthMonth != null && m.BirthDay != null).ToListAsync();
        foreach (var member in celebrated)
        {
            var date = BirthdayRules.Next(member.BirthMonth!.Value, member.BirthDay!.Value, today);
            var days = date.DayNumber - today.DayNumber;

            string body;
            if (days == WeekAhead && member.BirthdayWeekNotifiedFor != date)
            {
                member.BirthdayWeekNotifiedFor = date;
                body = $"L'anniversaire de {member.Name}, c'est dans une semaine";
            }
            else if (days == 0 && member.BirthdayDayNotifiedFor != date)
            {
                member.BirthdayDayNotifiedFor = date;
                body = $"C'est l'anniversaire de {member.Name} aujourd'hui";
            }
            else
            {
                continue;
            }

            await db.SaveChangesAsync();
            var others = await db.Members.Where(m => m.Id != member.Id).Select(m => m.Id).ToListAsync();
            await notifier.NotifyAsync(others, new PushMessage("Anniversaire", body, "/groupe/anniversaires"));
            sent++;
        }

        return sent;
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
                var birthdays = await scope.ServiceProvider.GetRequiredService<BirthdayReminders>().RunAsync();
                if (birthdays > 0) logger.LogInformation("{Count} rappel(s) d'anniversaire envoyé(s)", birthdays);
            }
            catch (Exception error)
            {
                logger.LogError(error, "Les relances ont échoué");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
