using System.Net;
using Fap.Api.Features;
using Microsoft.Extensions.DependencyInjection;

namespace Fap.Api.Tests;

public class BirthdayRulesTests
{
    [Theory]
    [InlineData(2, 29, true)]
    [InlineData(2, 30, false)]
    [InlineData(4, 31, false)]
    [InlineData(12, 31, true)]
    [InlineData(13, 1, false)]
    [InlineData(0, 1, false)]
    [InlineData(1, 0, false)]
    public void Une_date_impossible_est_refusee_et_le_29_fevrier_accepte(int month, int day, bool valid) =>
        Assert.Equal(valid, BirthdayRules.IsValid(month, day));

    [Fact]
    public void Le_jour_meme_il_reste_zero_jour_et_demain_un()
    {
        Assert.Equal(0, BirthdayRules.DaysUntil(11, 14, new DateOnly(2026, 11, 14)));
        Assert.Equal(1, BirthdayRules.DaysUntil(11, 15, new DateOnly(2026, 11, 14)));
    }

    [Fact]
    public void Un_anniversaire_deja_passe_cette_annee_se_compte_vers_l_annee_suivante()
    {
        Assert.Equal(364, BirthdayRules.DaysUntil(11, 13, new DateOnly(2026, 11, 14)));
        Assert.Equal(6, BirthdayRules.DaysUntil(1, 5, new DateOnly(2026, 12, 30)));
    }

    [Fact]
    public void Un_29_fevrier_se_fete_le_28_les_annees_non_bissextiles()
    {
        Assert.Equal(new DateOnly(2027, 2, 28), BirthdayRules.Next(2, 29, new DateOnly(2027, 1, 10)));
        Assert.Equal(new DateOnly(2028, 2, 29), BirthdayRules.Next(2, 29, new DateOnly(2028, 1, 10)));
        Assert.Equal(8, BirthdayRules.DaysUntil(2, 29, new DateOnly(2027, 2, 20)));
        Assert.Equal(9, BirthdayRules.DaysUntil(2, 29, new DateOnly(2028, 2, 20)));

        // Le 28 février 2027 est passé : le prochain est celui de 2028, bissextile.
        Assert.Equal(new DateOnly(2028, 2, 29), BirthdayRules.Next(2, 29, new DateOnly(2027, 3, 1)));
    }
}

public class BirthdayTests(FapApp app) : IClassFixture<FapApp>
{
    private async Task<HttpClient> As(string name) => (await app.ClientsAsync())[name];

    private async Task SetAsync(string name, int? month, int? day) =>
        Assert.Equal(HttpStatusCode.NoContent, (await (await As(name)).PutAsync("/api/me/birthday", new { month, day })).StatusCode);

    [Fact]
    public async Task Une_date_impossible_donne_400_et_le_29_fevrier_passe()
    {
        var rider = await As("Rider");
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PutAsync("/api/me/birthday", new { month = 2, day = 30 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PutAsync("/api/me/birthday", new { month = 3, day = (int?)null })).StatusCode);
        await SetAsync("Rider", 2, 29);
        Assert.Equal(29, Assert.Single(await rider.GetAsync<BirthdayDto[]>("/api/birthdays")).Day);

        // Effacer sa date la retire de la liste.
        await SetAsync("Rider", null, null);
        Assert.Empty(await rider.GetAsync<BirthdayDto[]>("/api/birthdays"));
    }

    [Fact]
    public async Task La_liste_va_du_plus_proche_au_plus_lointain_d_apres_l_horloge()
    {
        app.Time.Now = new DateTimeOffset(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);
        await SetAsync("Mammouth", 1, 2);
        await SetAsync("Quent", 12, 21);
        await SetAsync("Kiki", 12, 20);

        var list = await (await As("Masquence")).GetAsync<BirthdayDto[]>("/api/birthdays");

        Assert.Equal([0, 1, 13], list.Select(b => b.DaysUntil));
        Assert.Equal([await Soirees.IdOfAsync(app, "Kiki"), await Soirees.IdOfAsync(app, "Quent"), await Soirees.IdOfAsync(app, "Mammouth")], list.Select(b => b.MemberId));
        await SetAsync("Mammouth", null, null);
        await SetAsync("Quent", null, null);
        await SetAsync("Kiki", null, null);
    }
}

public class BirthdayReminderTests(FapApp app) : IClassFixture<FapApp>
{
    [Fact]
    public async Task Les_quatre_autres_sont_prevenus_une_semaine_avant_puis_le_jour_meme_chacun_une_seule_fois()
    {
        await GroupTools.SubscribeAllAsync(app);
        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var rider = (await app.ClientsAsync())["Rider"];
        (await rider.PutAsync("/api/me/birthday", new { month = 4, day = 3 })).EnsureSuccessStatusCode();

        async Task<int> RunAsync()
        {
            using var scope = app.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<BirthdayReminders>().RunAsync();
        }

        // Six jours avant : trop tôt, rien ne part.
        app.Time.Now = new DateTimeOffset(2027, 3, 28, 17, 0, 0, TimeSpan.Zero);
        app.Pushes.Sent.Clear();
        Assert.Equal(0, await RunAsync());
        Assert.Empty(app.Pushes.Sent);

        // Sept jours avant : un rappel, aux quatre autres, une seule fois même si le travail repasse.
        app.Time.Now = new DateTimeOffset(2027, 3, 27, 17, 0, 0, TimeSpan.Zero);
        Assert.Equal(1, await RunAsync());
        Assert.Equal(0, await RunAsync());
        Assert.Equal(4, app.Pushes.Sent.Count);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == riderId);
        Assert.All(app.Pushes.Sent, p => Assert.Equal("L'anniversaire de Rider, c'est dans une semaine", p.Message.Body));

        // Le jour même : un second rappel, une seule fois lui aussi.
        app.Pushes.Sent.Clear();
        app.Time.Now = new DateTimeOffset(2027, 4, 3, 17, 0, 0, TimeSpan.Zero);
        Assert.Equal(1, await RunAsync());
        Assert.Equal(0, await RunAsync());
        Assert.Equal(4, app.Pushes.Sent.Count);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == riderId);
        Assert.All(app.Pushes.Sent, p => Assert.Equal("C'est l'anniversaire de Rider aujourd'hui", p.Message.Body));

        // L'année suivante, ça repart.
        app.Time.Now = new DateTimeOffset(2028, 3, 27, 17, 0, 0, TimeSpan.Zero);
        Assert.Equal(1, await RunAsync());
    }

    [Fact]
    public async Task Les_rappels_d_anniversaire_ne_comptent_pas_dans_la_relance_quotidienne()
    {
        await GroupTools.SubscribeAllAsync(app);
        var kiki = (await app.ClientsAsync())["Kiki"];
        (await kiki.PutAsync("/api/me/birthday", new { month = 9, day = 10 })).EnsureSuccessStatusCode();
        app.Time.Now = new DateTimeOffset(2027, 9, 10, 17, 0, 0, TimeSpan.Zero);

        using var scope = app.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<BirthdayReminders>().RunAsync();

        // Aucun membre n'a été marqué comme relancé aujourd'hui.
        var db = scope.ServiceProvider.GetRequiredService<Data.FapDb>();
        Assert.All(db.Members, m => Assert.Null(m.LastRemindedOn));
    }
}
