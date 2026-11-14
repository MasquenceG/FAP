using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;

namespace Fap.Api.Tests;

public class WeekRulesTests
{
    private static readonly int[] Members = [1, 2, 3, 4, 5];
    private static readonly DateOnly W1 = new(2027, 7, 3);
    private static readonly DateOnly W2 = W1.AddDays(7);
    private static readonly DateOnly W3 = W1.AddDays(14);
    private static readonly DateOnly W4 = W1.AddDays(21);

    private static WeekAvailability Row(int member, DateOnly week, WeekStatus status) =>
        new() { MemberId = member, WeekStart = week, Status = status };

    private static IEnumerable<WeekAvailability> All(DateOnly week, WeekStatus status, params int[] members) =>
        members.Select(m => Row(m, week, status));

    [Fact]
    public void Les_semaines_a_5_passent_avant_celles_a_4_qui_disent_qui_manque()
    {
        var declared = All(W1, WeekStatus.Possible, 1, 2, 3, 4)
            .Concat(All(W1, WeekStatus.Booked, 5))
            .Concat(All(W2, WeekStatus.Booked, 1, 2, 3, 4))
            .Concat(All(W2, WeekStatus.Impossible, 5));

        var ranked = WeekRules.Rank(Members, declared, [W1, W2]);

        Assert.Equal([W1, W2], ranked.Select(w => w.WeekStart));
        Assert.Equal([5], ranked[1].MissingIds);
        Assert.Empty(ranked[0].MissingIds);
    }

    [Fact]
    public void Dans_un_meme_groupe_les_conges_poses_passent_avant_puis_les_plus_proches()
    {
        var declared = All(W1, WeekStatus.Possible, 1, 2, 3, 4, 5)
            .Concat(All(W2, WeekStatus.Possible, 1, 2, 3, 4, 5))
            .Concat(All(W3, WeekStatus.Possible, 1, 2, 3, 4).Concat(All(W3, WeekStatus.Booked, 5)))
            .Concat(All(W4, WeekStatus.Booked, 1, 2, 3, 4, 5));

        var ranked = WeekRules.Rank(Members, declared, [W1, W2, W3, W4]);

        // W4 : 5 congés posés. W3 : 1 congé. W1 et W2 : aucun, le plus proche d'abord.
        Assert.Equal([W4, W3, W1, W2], ranked.Select(w => w.WeekStart));
        Assert.Equal(5, ranked[0].BookedCount);
    }

    [Fact]
    public void Moins_de_4_ou_sans_reponse_la_semaine_n_est_pas_proposee()
    {
        var declared = All(W1, WeekStatus.Possible, 1, 2, 3)
            .Concat(All(W1, WeekStatus.Impossible, 4, 5))
            .Concat(All(W2, WeekStatus.Possible, 1, 2, 3));

        // W2 : le 4e et le 5e n'ont rien dit, donc on ne sait pas : elle ne tient pas pour eux.
        Assert.Empty(WeekRules.Rank(Members, declared, [W1, W2, W3]));
    }
}

public class WeekTests(FapApp app) : IClassFixture<FapApp>
{
    private static DateOnly Saturday(int weeks) => FapApp.FutureFriday(weeks).AddDays(1);

    [Fact]
    public async Task La_liste_donne_les_prochains_samedis_avec_le_statut_de_chacun()
    {
        var clients = await app.ClientsAsync();
        var weeks = await clients["Kiki"].GetAsync<WeekDto[]>("/api/weeks");

        Assert.Equal(26, weeks.Length);
        Assert.All(weeks, w => Assert.Equal(DayOfWeek.Saturday, w.WeekStart.DayOfWeek));
        Assert.All(weeks, w => Assert.Equal(5, w.Statuses.Count));
        Assert.All(weeks, w => Assert.All(w.Statuses, s => Assert.Null(s.Status)));
        Assert.True(weeks[0].WeekStart > DateOnly.FromDateTime(DateTime.UtcNow).AddDays(7 * WeekRules.LeadWeeks));
        Assert.Equal(weeks[0].WeekStart.AddDays(7), weeks[1].WeekStart);
        Assert.Equal(52, (await clients["Kiki"].GetAsync<WeekDto[]>("/api/weeks?count=200")).Length);
    }

    [Fact]
    public async Task Je_declare_mes_semaines_et_je_peux_les_effacer()
    {
        var clients = await app.ClientsAsync();
        var quent = clients["Quent"];
        var quentId = await Soirees.IdOfAsync(app, "Quent");
        var week = Saturday(3);

        (await quent.PutAsync("/api/weeks", new { items = new[] { new { weekStart = week, status = "booked" } } })).EnsureSuccessStatusCode();
        var weeks = await clients["Rider"].GetAsync<WeekDto[]>("/api/weeks");
        Assert.Equal(WeekStatus.Booked, weeks.Single(w => w.WeekStart == week).Statuses.Single(s => s.MemberId == quentId).Status);

        (await quent.PutAsync("/api/weeks", new { items = new[] { new { weekStart = week, status = "impossible" } } })).EnsureSuccessStatusCode();
        weeks = await quent.GetAsync<WeekDto[]>("/api/weeks");
        Assert.Equal(WeekStatus.Impossible, weeks.Single(w => w.WeekStart == week).Statuses.Single(s => s.MemberId == quentId).Status);

        (await quent.PutAsync("/api/weeks", new { items = new[] { new { weekStart = week, status = (string?)null } } })).EnsureSuccessStatusCode();
        weeks = await quent.GetAsync<WeekDto[]>("/api/weeks");
        Assert.Null(weeks.Single(w => w.WeekStart == week).Statuses.Single(s => s.MemberId == quentId).Status);
    }

    [Fact]
    public async Task Un_jour_qui_n_est_pas_un_samedi_ou_une_date_passee_est_refuse()
    {
        var kiki = (await app.ClientsAsync())["Kiki"];
        var notSaturday = Saturday(2).AddDays(1);
        var past = new DateOnly(2020, 1, 4);
        Assert.Equal(DayOfWeek.Saturday, past.DayOfWeek);

        foreach (var date in new[] { notSaturday, past })
        {
            var response = await kiki.PutAsync("/api/weeks", new { items = new[] { new { weekStart = date, status = "possible" } } });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await kiki.PutAsync("/api/weeks", new { items = Array.Empty<object>() })).StatusCode);
    }
}
