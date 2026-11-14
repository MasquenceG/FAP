using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;
using Microsoft.Extensions.DependencyInjection;

namespace Fap.Api.Tests;

public class TripRulesTests
{
    [Fact]
    public void Le_prix_par_personne_compte_les_membres_qui_partent_et_leurs_invites()
    {
        TripMember Member(int id, bool going, int guests) => new() { MemberId = id, Going = going, GuestCount = guests };
        var members = new[] { Member(1, true, 1), Member(2, true, 0), Member(3, true, 0), Member(4, true, 0), Member(5, false, 3) };

        // 4 membres + 1 invité : les 3 invités de celui qui ne part pas ne comptent pas.
        Assert.Equal(5, TripRules.People(members));
        Assert.Equal(200, TripRules.PricePerPerson(1000, 5));
        Assert.Equal(167, TripRules.PricePerPerson(1000, 6));
        Assert.Null(TripRules.PricePerPerson(null, 5));
        Assert.Null(TripRules.PricePerPerson(1000, 0));
    }
}

/// <summary>Outils communs aux tests de voyage.</summary>
public abstract class TripTestBase(FapApp fapApp)
{
    protected FapApp app { get; } = fapApp;

    protected static readonly string[] Everyone = ["Masquence", "Mammouth", "Rider", "Quent", "Kiki"];

    protected static DateOnly Saturday(int weeks) => FapApp.FutureFriday(weeks).AddDays(1);

    protected async Task<HttpClient> Client(string name) => (await app.ClientsAsync())[name];

    protected async Task<TripDto> CreateAsync(TripKind kind = TripKind.Summer, string title = "Croatie")
    {
        var response = await (await Client("Masquence")).PostAsync("/api/trips", new CreateTrip(title, kind));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.ReadAsync<TripDto>();
    }

    protected async Task<TripDto> GetAsync(int id) => await (await Client("Kiki")).GetAsync<TripDto>($"/api/trips/{id}");

    protected async Task<TripDto> OptionAsync(string who, TripDto trip, NewOption option) =>
        await (await (await Client(who)).PostAsync($"/api/trips/{trip.Id}/options", option)).ReadAsync<TripDto>();

    protected async Task ApproveAsync(string who, TripDto trip, int optionId, bool approve = true) =>
        (await (await Client(who)).PutAsync($"/api/trips/{trip.Id}/options/{optionId}/vote", new VoteBody(approve))).EnsureSuccessStatusCode();

    protected async Task<TripDto> CloseAsync(TripDto trip, int? optionId = null) =>
        await (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/close-stage", new CloseStage(optionId))).ReadAsync<TripDto>();

    protected async Task<HttpResponseMessage> GoingAsync(string who, int tripId, bool going, int guests = 0) =>
        await (await Client(who)).PutAsync($"/api/trips/{tripId}/me", new TripMeUpdate(going, guests, null, false, false));

    protected async Task<int> RunRemindersAsync()
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<Reminders>().RunAsync();
    }
}

public class TripTests(FapApp app) : TripTestBase(app), IClassFixture<FapApp>
{
    [Fact]
    public async Task Seul_l_admin_cree_un_voyage_avec_les_5_membres()
    {
        var response = await (await Client("Kiki")).PostAsync("/api/trips", new CreateTrip("Interdit", TripKind.Ski));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);

        var bad = await (await Client("Masquence")).PostAsync("/api/trips", new CreateTrip("  ", TripKind.Ski));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var tooLong = await (await Client("Masquence")).PostAsync("/api/trips", new CreateTrip(new string('a', 61), TripKind.Ski));
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);

        var trip = await CreateAsync(TripKind.Ski, "Les Arcs");
        Assert.Equal(TripStage.Dates, trip.Stage);
        Assert.Equal(TripStatus.Planning, trip.Status);
        Assert.Equal(5, trip.Members.Count);
        Assert.All(trip.Members, m => Assert.True(m.Going));
        Assert.False(trip.BelowMinimum);
        Assert.Equal(5, trip.PeopleCount);
    }

    [Fact]
    public async Task Un_voyage_d_ete_va_des_dates_jusqu_a_pret_puis_archive()
    {
        var trip = await CreateAsync();
        var week = Saturday(4);

        // Les semaines que le groupe a déclarées sont suggérées, avec celui qui manque.
        var clients = await app.ClientsAsync();
        var suggestedWeek = Saturday(6);
        foreach (var name in new[] { "Masquence", "Mammouth", "Rider", "Quent" })
        {
            (await clients[name].PutAsync("/api/weeks", new { items = new[] { new { weekStart = suggestedWeek, status = "possible" } } })).EnsureSuccessStatusCode();
        }

        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        trip = await GetAsync(trip.Id);
        var suggestion = Assert.Single(trip.SuggestedWeeks, w => w.WeekStart == suggestedWeek);
        Assert.Equal([kikiId], suggestion.MissingIds);

        // Dates : Rider propose une semaine, deux approuvent, l'admin clôt sans choisir.
        trip = await OptionAsync("Rider", trip, new NewOption(null, week, null, null, null));
        var dates = Assert.Single(trip.Options);
        Assert.Equal(TripStage.Dates, dates.Stage);
        await ApproveAsync("Rider", trip, dates.Id);
        await ApproveAsync("Quent", trip, dates.Id);
        trip = await CloseAsync(trip);
        Assert.Equal(week, trip.WeekStart);
        Assert.Equal(TripStage.Budget, trip.Stage);
        using (var scope = app.Services.CreateScope())
        {
            Assert.Equal(week.DayNumber - scope.ServiceProvider.GetRequiredService<Clock>().Today.DayNumber, trip.DaysLeft);
        }

        trip = await OptionAsync("Mammouth", trip, new NewOption(null, null, 600, null, null));
        trip = await CloseAsync(trip, trip.Options.Single(o => o.Stage == TripStage.Budget).Id);
        Assert.Equal(600, trip.BudgetPerPerson);
        Assert.Equal(TripStage.Destination, trip.Stage);

        trip = await OptionAsync("Kiki", trip, new NewOption("Croatie", null, null, null, "Plages et criques"));
        trip = await CloseAsync(trip);
        Assert.Equal("Croatie", trip.Destination);
        Assert.Equal(TripStage.Lodging, trip.Stage);

        trip = await OptionAsync("Quent", trip, new NewOption("Villa à Split", null, 1500, "https://www.airbnb.fr/rooms/1", null));
        trip = await CloseAsync(trip);
        var villa = trip.Options.Single(o => o.Stage == TripStage.Lodging);
        Assert.Equal(villa.Id, trip.ChosenLodgingId);
        Assert.Equal(300, villa.PricePerPerson);
        Assert.Equal(TripStage.Transport, trip.Stage);

        // Transport puis checklist se closent sans option.
        trip = await CloseAsync(trip);
        Assert.Equal(TripStage.Checklist, trip.Stage);
        Assert.Equal(TripStatus.Planning, trip.Status);
        trip = await CloseAsync(trip);
        Assert.Equal(TripStatus.Ready, trip.Status);

        // Archive : admin seulement, coût et album.
        var archive = new ArchiveTrip(7200, "https://photos.google.com/share/abc");
        Assert.Equal(HttpStatusCode.Forbidden, (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/archive", archive)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/archive", new ArchiveTrip(10, "http://pas-https.test"))).StatusCode);
        var done = await (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/archive", archive)).ReadAsync<TripDto>();
        Assert.Equal(TripStatus.Done, done.Status);
        Assert.Equal(7200, done.FinalCost);

        var list = await (await Client("Kiki")).GetAsync<TripDto[]>("/api/trips");
        Assert.Equal(TripStatus.Done, list.Single(t => t.Id == trip.Id).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/cancel", new { })).StatusCode);
    }

    [Fact]
    public async Task Sans_option_choisie_la_plus_approuvee_gagne_et_a_egalite_la_plus_ancienne()
    {
        var trip = await CreateAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/close-stage", new CloseStage(null))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/close-stage", new CloseStage(null))).StatusCode);

        var first = Saturday(8);
        var second = Saturday(9);
        trip = await OptionAsync("Rider", trip, new NewOption(null, first, null, null, null));
        trip = await OptionAsync("Rider", trip, new NewOption(null, second, null, null, null));
        var (a, b) = (trip.Options[0], trip.Options[1]);

        // Doublon de semaine et option hors étape : refusés.
        var duplicate = await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/options", new NewOption(null, first, null, null, null));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        var notSaturday = await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/options", new NewOption(null, first.AddDays(1), null, null, null));
        Assert.Equal(HttpStatusCode.BadRequest, notSaturday.StatusCode);

        // Égalité 1 – 1 : la plus ancienne. Puis la seconde prend l'avantage.
        await ApproveAsync("Kiki", trip, a.Id);
        await ApproveAsync("Quent", trip, b.Id);
        var tie = await GetAsync(trip.Id);
        Assert.Equal(first, (await CloseAsync(tie)).WeekStart);

        trip = await CreateAsync();
        trip = await OptionAsync("Rider", trip, new NewOption(null, first, null, null, null));
        trip = await OptionAsync("Rider", trip, new NewOption(null, second, null, null, null));
        await ApproveAsync("Kiki", trip, trip.Options[1].Id);
        await ApproveAsync("Quent", trip, trip.Options[1].Id);
        await ApproveAsync("Rider", trip, trip.Options[0].Id);
        Assert.Equal(second, (await CloseAsync(trip)).WeekStart);
    }

    [Fact]
    public async Task Le_prix_d_un_logement_se_partage_entre_les_membres_et_leurs_invites()
    {
        var trip = await CreateAsync();
        foreach (var stage in new[] { 0, 1, 2 })
        {
            trip = stage switch
            {
                0 => await OptionAsync("Rider", trip, new NewOption(null, Saturday(10), null, null, null)),
                1 => await OptionAsync("Rider", trip, new NewOption(null, null, 500, null, null)),
                _ => await OptionAsync("Rider", trip, new NewOption("Lisbonne", null, null, null, null)),
            };
            trip = await CloseAsync(trip);
        }

        trip = await OptionAsync("Quent", trip, new NewOption("Loft", null, 1200, "https://www.booking.com/h/1", "Vue mer"));
        Assert.Equal(240, trip.Options.Single(o => o.Stage == TripStage.Lodging).PricePerPerson);

        (await GoingAsync("Mammouth", trip.Id, true, guests: 1)).EnsureSuccessStatusCode();
        (await GoingAsync("Kiki", trip.Id, true, guests: 1)).EnsureSuccessStatusCode();
        trip = await GetAsync(trip.Id);
        Assert.Equal(7, trip.PeopleCount);
        Assert.Equal(172, trip.Options.Single(o => o.Stage == TripStage.Lodging).PricePerPerson);

        // Le lien doit être en https.
        var bad = await (await Client("Quent")).PostAsync($"/api/trips/{trip.Id}/options", new NewOption("Gîte", null, 900, "http://pas-https.test", null));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }

    [Fact]
    public async Task Nouveau_voyage_et_etape_close_previennent_ceux_qui_partent()
    {
        var kiki = await Client("Kiki");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        var masqId = await Soirees.IdOfAsync(app, "Masquence");
        await kiki.PostAsync("/api/push/subscriptions", new SubscribeRequest("https://push.test/kiki-notif", new SubscriptionKeys("a", "b")));
        await (await Client("Masquence")).PostAsync("/api/push/subscriptions", new SubscribeRequest("https://push.test/masq-notif", new SubscriptionKeys("a", "b")));
        app.Pushes.Sent.Clear();

        var trip = await CreateAsync(title: "Sardaigne");
        var created = Assert.Single(app.Pushes.Sent, p => p.MemberId == kikiId);
        Assert.Equal("Nouveau voyage : Sardaigne", created.Message.Title);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == masqId);

        trip = await OptionAsync("Rider", trip, new NewOption(null, Saturday(14), null, null, null));
        app.Pushes.Sent.Clear();
        await CloseAsync(trip);
        var closed = Assert.Single(app.Pushes.Sent, p => p.MemberId == kikiId);
        Assert.StartsWith("Dates : ", closed.Message.Body);
        Assert.Equal($"/voyages/{trip.Id}", closed.Message.Url);
    }

    [Fact]
    public async Task Au_ski_chacun_dit_son_niveau_et_ses_besoins()
    {
        var trip = await CreateAsync(TripKind.Ski, "Tignes");
        var update = new TripMeUpdate(true, 0, SkiLevel.Advanced, true, true);
        var updated = await (await (await Client("Rider")).PutAsync($"/api/trips/{trip.Id}/me", update)).ReadAsync<TripDto>();
        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var mine = updated.Members.Single(m => m.MemberId == riderId);
        Assert.Equal(SkiLevel.Advanced, mine.SkiLevel);
        Assert.True(mine.NeedsRental);
        Assert.True(mine.NeedsPass);

        var tooMany = await (await Client("Rider")).PutAsync($"/api/trips/{trip.Id}/me", update with { GuestCount = 10 });
        Assert.Equal(HttpStatusCode.BadRequest, tooMany.StatusCode);

        // En été, ces champs n'ont pas de sens : ils ne sont pas gardés.
        var summer = await CreateAsync();
        var kept = await (await (await Client("Rider")).PutAsync($"/api/trips/{summer.Id}/me", update)).ReadAsync<TripDto>();
        Assert.Null(kept.Members.Single(m => m.MemberId == riderId).SkiLevel);
    }

    [Fact]
    public async Task Le_transport_compte_les_places_les_invites_et_une_seule_voiture_par_membre()
    {
        var trip = await CreateAsync();
        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var quentId = await Soirees.IdOfAsync(app, "Quent");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        (await GoingAsync("Rider", trip.Id, true, guests: 1)).EnsureSuccessStatusCode();
        (await GoingAsync("Quent", trip.Id, true, guests: 1)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await (await Client("Rider")).PostAsync($"/api/trips/{trip.Id}/cars", new NewCar(0))).StatusCode);
        trip = await (await (await Client("Rider")).PostAsync($"/api/trips/{trip.Id}/cars", new NewCar(3))).ReadAsync<TripDto>();
        var car = Assert.Single(trip.Cars);

        // Une voiture par conducteur ; l'invité de Rider prend déjà 1 place sur 3.
        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Rider")).PostAsync($"/api/trips/{trip.Id}/cars", new NewCar(2))).StatusCode);
        Assert.Equal((1, 2), (car.SeatsTaken, car.SeatsLeft));

        // Quent + son invité = 2 places : il reste juste ce qu'il faut.
        trip = await (await (await Client("Quent")).PutAsync($"/api/trips/{trip.Id}/cars/{car.Id}/seat", new SeatBody(true))).ReadAsync<TripDto>();
        car = trip.Cars.Single();
        Assert.Equal([quentId], car.PassengerIds);
        Assert.Equal(0, car.SeatsLeft);
        Assert.DoesNotContain(quentId, trip.WithoutCarIds);
        Assert.DoesNotContain(riderId, trip.WithoutCarIds);
        Assert.Contains(kikiId, trip.WithoutCarIds);

        // Plein : Kiki est refusé. Un conducteur ne monte pas ailleurs.
        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Kiki")).PutAsync($"/api/trips/{trip.Id}/cars/{car.Id}/seat", new SeatBody(true))).StatusCode);

        trip = await (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/cars", new NewCar(4))).ReadAsync<TripDto>();
        var other = trip.Cars.Single(c => c.DriverId == kikiId);
        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Kiki")).PutAsync($"/api/trips/{trip.Id}/cars/{car.Id}/seat", new SeatBody(true))).StatusCode);

        // Quent change de voiture : il n'est plus que dans une.
        trip = await (await (await Client("Quent")).PutAsync($"/api/trips/{trip.Id}/cars/{other.Id}/seat", new SeatBody(true))).ReadAsync<TripDto>();
        Assert.Empty(trip.Cars.Single(c => c.Id == car.Id).PassengerIds);
        Assert.Equal([quentId], trip.Cars.Single(c => c.Id == other.Id).PassengerIds);

        // Il descend ; seuls son conducteur ou l'admin retirent une voiture.
        trip = await (await (await Client("Quent")).PutAsync($"/api/trips/{trip.Id}/cars/{other.Id}/seat", new SeatBody(false))).ReadAsync<TripDto>();
        Assert.Contains(quentId, trip.WithoutCarIds);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await Client("Quent")).DeleteAsync($"/api/trips/{trip.Id}/cars/{car.Id}")).StatusCode);
        trip = await (await (await Client("Masquence")).DeleteAsync($"/api/trips/{trip.Id}/cars/{car.Id}")).ReadAsync<TripDto>();
        Assert.Single(trip.Cars);
    }

    [Fact]
    public async Task Les_taches_se_creent_s_attribuent_se_cochent_et_se_suppriment()
    {
        var trip = await CreateAsync();
        var quentId = await Soirees.IdOfAsync(app, "Quent");
        var due = Saturday(5);

        Assert.Equal(HttpStatusCode.BadRequest, (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/tasks", new TaskBody(" ", null, null, false))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/tasks", new TaskBody(new string('x', 101), null, null, false))).StatusCode);

        trip = await (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/tasks", new TaskBody("Réserver les billets", quentId, due, false))).ReadAsync<TripDto>();
        var task = Assert.Single(trip.Tasks);
        Assert.Equal((quentId, due, false), (task.AssigneeId, task.DueDate, task.Done));

        trip = await (await (await Client("Quent")).PutAsync($"/api/trips/{trip.Id}/tasks/{task.Id}", new TaskBody("Réserver les billets", quentId, due, true))).ReadAsync<TripDto>();
        Assert.True(trip.Tasks.Single().Done);

        Assert.Equal(HttpStatusCode.Forbidden, (await (await Client("Rider")).DeleteAsync($"/api/trips/{trip.Id}/tasks/{task.Id}")).StatusCode);
        trip = await (await (await Client("Quent")).DeleteAsync($"/api/trips/{trip.Id}/tasks/{task.Id}")).ReadAsync<TripDto>();
        Assert.Empty(trip.Tasks);
    }

    [Fact]
    public async Task Un_voyage_annule_n_evolue_plus_et_disparait_de_la_liste()
    {
        var trip = await CreateAsync(title: "Annulé");
        Assert.Equal(HttpStatusCode.Forbidden, (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/cancel", new { })).StatusCode);
        (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/cancel", new { })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Rider")).PostAsync($"/api/trips/{trip.Id}/options", new NewOption(null, Saturday(7), null, null, null))).StatusCode);
        Assert.DoesNotContain(await (await Client("Kiki")).GetAsync<TripDto[]>("/api/trips"), t => t.Id == trip.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await (await Client("Kiki")).GetAsync("/api/trips/99999")).StatusCode);
    }
}

/// <summary>Une classe par scénario de relance : une relance par jour et par membre, tous voyages confondus, fausserait les autres tests.</summary>
public class TripWithdrawalTests(FapApp app) : TripTestBase(app), IClassFixture<FapApp>
{
    [Fact]
    public async Task Un_membre_qui_se_retire_ne_vote_plus_n_est_plus_relance_et_le_voyage_le_signale()
    {
        var trip = await CreateAsync();
        var rider = await Client("Rider");
        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        trip = await OptionAsync("Masquence", trip, new NewOption(null, Saturday(11), null, null, null));
        var optionId = trip.Options.Single().Id;

        (await GoingAsync("Kiki", trip.Id, false)).EnsureSuccessStatusCode();
        trip = await GetAsync(trip.Id);
        Assert.False(trip.BelowMinimum);
        Assert.Equal(4, trip.PeopleCount);

        // Kiki garde la lecture mais ne propose ni ne vote.
        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Kiki")).PutAsync($"/api/trips/{trip.Id}/options/{optionId}/vote", new VoteBody(true))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await (await Client("Kiki")).PostAsync($"/api/trips/{trip.Id}/options", new NewOption(null, Saturday(12), null, null, null))).StatusCode);
        Assert.Equal(trip.Id, (await (await Client("Kiki")).GetAsync<TripDto>($"/api/trips/{trip.Id}")).Id);

        // Relances : le lendemain, Rider (qui part, sans vote) est relancé ; Kiki jamais pour ce voyage.
        await rider.PostAsync("/api/push/subscriptions", new SubscribeRequest("https://push.test/rider-trip", new SubscriptionKeys("a", "b")));
        await (await Client("Kiki")).PostAsync("/api/push/subscriptions", new SubscribeRequest("https://push.test/kiki-trip", new SubscriptionKeys("a", "b")));
        app.Time.Now = app.Time.Now.AddDays(1);
        app.Pushes.Sent.Clear();
        await RunRemindersAsync();
        var forTrip = app.Pushes.Sent.Where(p => p.Message.Url == $"/voyages/{trip.Id}").ToList();
        Assert.Contains(forTrip, p => p.MemberId == riderId);
        Assert.DoesNotContain(forTrip, p => p.MemberId == kikiId);

        // Un 2e retrait : sous le minimum, signalé sans rien bloquer.
        (await GoingAsync("Quent", trip.Id, false)).EnsureSuccessStatusCode();
        trip = await GetAsync(trip.Id);
        Assert.True(trip.BelowMinimum);
        Assert.Equal(HttpStatusCode.OK, (await (await Client("Masquence")).PostAsync($"/api/trips/{trip.Id}/close-stage", new CloseStage(null))).StatusCode);
    }

}

public class TripReminderTests(FapApp app) : TripTestBase(app), IClassFixture<FapApp>
{
    [Fact]
    public async Task Les_relances_de_voyage_attendent_le_lendemain_de_l_etape_et_s_arretent_au_vote()
    {
        var trip = await CreateAsync();
        var mammouth = await Client("Mammouth");
        var mammouthId = await Soirees.IdOfAsync(app, "Mammouth");
        await mammouth.PostAsync("/api/push/subscriptions", new SubscribeRequest("https://push.test/mammouth-trip", new SubscriptionKeys("a", "b")));
        IEnumerable<PushMessage> Reminders() => app.Pushes.Sent
            .Where(p => p.MemberId == mammouthId && p.Message.Url == $"/voyages/{trip.Id}")
            .Select(p => p.Message);

        // Sans option, il n'y a rien à voter : pas de relance, même le lendemain.
        app.Time.Now = app.Time.Now.AddDays(1);
        app.Pushes.Sent.Clear();
        await RunRemindersAsync();
        Assert.Empty(Reminders());

        // Une option arrive : l'étape s'est ouverte la veille, Mammouth est en retard, une seule relance par jour.
        trip = await OptionAsync("Rider", trip, new NewOption(null, Saturday(13), null, null, null));
        app.Pushes.Sent.Clear();
        await RunRemindersAsync();
        Assert.Single(Reminders());
        await RunRemindersAsync();
        Assert.Single(Reminders());

        // Il approuve : plus relancé le jour suivant.
        await ApproveAsync("Mammouth", trip, trip.Options.Single().Id);
        app.Time.Now = app.Time.Now.AddDays(1);
        app.Pushes.Sent.Clear();
        await RunRemindersAsync();
        Assert.Empty(Reminders());
    }

}
