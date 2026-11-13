using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;

namespace Fap.Api.Tests;

public class AvailabilityTests(FapApp app) : IClassFixture<FapApp>
{
    private static Availability StatusOf(CalendarDto calendar, DateOnly date, DayPart part, int memberId) =>
        calendar.Weekends.SelectMany(w => w.Slots)
            .Single(s => s.Date == date && s.Part == part)
            .Statuses.Single(s => s.MemberId == memberId).Status;

    [Fact]
    public async Task Le_calendrier_liste_les_prochains_week_ends()
    {
        var kiki = (await app.ClientsAsync())["Kiki"];
        var calendar = await kiki.GetAsync<CalendarDto>("/api/calendar?weeks=6");

        Assert.Equal(6, calendar.Weekends.Count);
        Assert.All(calendar.Weekends, w => Assert.Equal(DayOfWeek.Friday, w.Friday.DayOfWeek));

        // Les week-ends à venir ont leurs trois créneaux, avec les 5 membres sur chacun.
        var later = calendar.Weekends[1];
        Assert.Equal(
            [(later.Friday, DayPart.Evening), (later.Friday.AddDays(1), DayPart.Day), (later.Friday.AddDays(1), DayPart.Evening)],
            later.Slots.Select(s => (s.Date, s.Part)));
        Assert.All(later.Slots, s => Assert.Equal(5, s.Statuses.Count));
    }

    [Fact]
    public async Task Chacun_declare_ses_dispos_creneau_par_creneau()
    {
        var clients = await app.ClientsAsync();
        var quent = clients["Quent"];
        var quentId = (await quent.GetAsync<MemberDto>("/api/me")).Id;
        var riderId = (await clients["Rider"].GetAsync<MemberDto>("/api/me")).Id;

        // Tant que personne n'a rien dit, on ne sait pas.
        var calendar = await quent.GetAsync<CalendarDto>("/api/calendar?weeks=4");
        var friday = calendar.Weekends[2].Friday;
        var saturday = friday.AddDays(1);
        Assert.Equal(Availability.Unknown, StatusOf(calendar, friday, DayPart.Evening, quentId));

        // Tout le week-end d'un coup, puis un créneau retiré à la main.
        var weekend = new AvailabilityUpdate(
        [
            new AvailabilityItem(friday, DayPart.Evening, Availability.Free),
            new AvailabilityItem(saturday, DayPart.Day, Availability.Free),
            new AvailabilityItem(saturday, DayPart.Evening, Availability.Free),
        ]);
        Assert.Equal(HttpStatusCode.NoContent, (await quent.PutAsync("/api/availability", weekend)).StatusCode);
        var busy = new AvailabilityUpdate([new AvailabilityItem(saturday, DayPart.Day, Availability.Busy)]);
        (await quent.PutAsync("/api/availability", busy)).EnsureSuccessStatusCode();

        calendar = await quent.GetAsync<CalendarDto>("/api/calendar?weeks=4");
        Assert.Equal(Availability.Free, StatusOf(calendar, friday, DayPart.Evening, quentId));
        Assert.Equal(Availability.Busy, StatusOf(calendar, saturday, DayPart.Day, quentId));
        Assert.Equal(Availability.Free, StatusOf(calendar, saturday, DayPart.Evening, quentId));

        // Ça ne vaut que pour ce week-end-là, et que pour lui.
        Assert.Equal(Availability.Unknown, StatusOf(calendar, friday.AddDays(7), DayPart.Evening, quentId));
        Assert.Equal(Availability.Unknown, StatusOf(calendar, friday, DayPart.Evening, riderId));

        // Effacer une dispo la rend inconnue.
        var clear = new AvailabilityUpdate([new AvailabilityItem(friday, DayPart.Evening, null)]);
        (await quent.PutAsync("/api/availability", clear)).EnsureSuccessStatusCode();
        calendar = await quent.GetAsync<CalendarDto>("/api/calendar?weeks=4");
        Assert.Equal(Availability.Unknown, StatusOf(calendar, friday, DayPart.Evening, quentId));
    }

    [Fact]
    public async Task On_ne_touche_pas_a_un_creneau_passe()
    {
        var kiki = (await app.ClientsAsync())["Kiki"];
        var yesterday = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-2);
        var update = new AvailabilityUpdate([new AvailabilityItem(yesterday, DayPart.Evening, Availability.Free)]);

        Assert.Equal(HttpStatusCode.BadRequest, (await kiki.PutAsync("/api/availability", update)).StatusCode);
    }
}
