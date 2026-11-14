using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;

namespace Fap.Api.Tests;

/// <summary>Outils communs : une soirée est un sondage calé.</summary>
internal static class Soirees
{
    /// <summary>Un sondage calé sur son premier créneau (soir), avec ces présents.</summary>
    public static async Task<PollDto> LockedAsync(FapApp app, string creator, int weeks, params string[] present)
    {
        var clients = await app.ClientsAsync();
        var friday = FapApp.FutureFriday(weeks);
        var body = new CreatePoll("Soirée", [new SlotRef(friday, DayPart.Evening), new SlotRef(friday.AddDays(1), DayPart.Evening)]);
        var poll = await (await clients[creator].PostAsync("/api/polls", body)).ReadAsync<PollDto>();

        foreach (var name in present)
        {
            var votes = new VotesUpdate([new VoteItem(poll.Slots[0].Id, VoteAnswer.Yes)]);
            (await clients[name].PutAsync($"/api/polls/{poll.Id}/votes", votes)).EnsureSuccessStatusCode();
        }

        var locked = await (await clients[creator].PostAsync($"/api/polls/{poll.Id}/lock", new LockPoll(poll.Slots[0].Id))).ReadAsync<PollDto>();
        Assert.Equal(PollStatus.Locked, locked.Status);
        return locked;
    }

    public static async Task<PollDto> OpenAsync(FapApp app, string creator, int weeks)
    {
        var friday = FapApp.FutureFriday(weeks);
        var body = new CreatePoll("Soirée", [new SlotRef(friday, DayPart.Evening)]);
        return await (await (await app.ClientsAsync())[creator].PostAsync("/api/polls", body)).ReadAsync<PollDto>();
    }

    public static async Task<int> IdOfAsync(FapApp app, string name) =>
        (await (await app.ClientsAsync())[name].GetAsync<MemberDto[]>("/api/members")).Single(m => m.Name == name).Id;
}

public class HostRulesTests
{
    private static readonly DateOnly D1 = new(2026, 1, 1);
    private static readonly DateOnly D2 = new(2026, 2, 1);

    [Fact]
    public void Celui_qui_n_a_jamais_recu_passe_avant_les_autres()
    {
        Assert.Equal(4, HostRules.Suggest([2, 3, 4], [(D1, 2), (D2, 3)]));
    }

    [Fact]
    public void Entre_hotes_on_prend_celui_qui_a_recu_le_moins_recemment()
    {
        Assert.Equal(3, HostRules.Suggest([2, 3, 4], [(D1, 3), (D2, 2), (D2, 4)]));
    }

    [Fact]
    public void Seule_la_derniere_fois_compte()
    {
        // 2 a reçu tôt puis tard, 3 une seule fois entre les deux : 3 est le moins récent.
        Assert.Equal(3, HostRules.Suggest([2, 3], [(D1, 2), (new DateOnly(2026, 1, 15), 3), (D2, 2)]));
    }

    [Fact]
    public void A_egalite_le_plus_petit_identifiant_gagne()
    {
        Assert.Equal(2, HostRules.Suggest([4, 3, 2], []));
        Assert.Equal(2, HostRules.Suggest([4, 3, 2], [(D1, 2), (D1, 3), (D1, 4)]));
    }

    [Fact]
    public void Les_absents_ne_sont_jamais_suggeres()
    {
        Assert.Equal(3, HostRules.Suggest([3], [(D1, 3), (D2, 1)]));
        Assert.Null(HostRules.Suggest([], [(D1, 3)]));
    }
}

public class PlaceTests(FapApp app) : IClassFixture<FapApp>
{
    private static PlaceUpdate Valid(string name = "Chez Rider") => new(name, "12 rue des Lilas", 2, "Dans la rue", "Sonnette cassée");

    [Fact]
    public async Task Ma_fiche_se_cree_se_remplace_et_se_supprime()
    {
        var clients = await app.ClientsAsync();
        var rider = clients["Rider"];
        var riderId = await Soirees.IdOfAsync(app, "Rider");

        var created = await (await rider.PutAsync("/api/places/mine", Valid())).ReadAsync<PlaceDto>();
        Assert.Equal(new PlaceDto(riderId, "Chez Rider", "12 rue des Lilas", 2, "Dans la rue", "Sonnette cassée"), created);

        await rider.PutAsync("/api/places/mine", new PlaceUpdate("  Chez Rider 2 ", "", 0, null, null));
        var places = await clients["Kiki"].GetAsync<PlaceDto[]>("/api/places");
        var mine = places.Single(p => p.MemberId == riderId);
        Assert.Equal(new PlaceDto(riderId, "Chez Rider 2", "", 0, "", ""), mine);

        Assert.Equal(HttpStatusCode.NoContent, (await rider.DeleteAsync("/api/places/mine")).StatusCode);
        Assert.DoesNotContain(await clients["Kiki"].GetAsync<PlaceDto[]>("/api/places"), p => p.MemberId == riderId);
        Assert.Equal(HttpStatusCode.NoContent, (await rider.DeleteAsync("/api/places/mine")).StatusCode);
    }

    [Fact]
    public async Task Chaque_membre_a_sa_propre_fiche()
    {
        var clients = await app.ClientsAsync();
        await clients["Quent"].PutAsync("/api/places/mine", Valid("Chez Quent"));
        await clients["Kiki"].PutAsync("/api/places/mine", Valid("Chez Kiki"));

        var names = (await clients["Mammouth"].GetAsync<PlaceDto[]>("/api/places")).Select(p => p.Name).ToList();
        Assert.Contains("Chez Quent", names);
        Assert.Contains("Chez Kiki", names);
    }

    [Theory]
    [InlineData("", "a", 1, "p", "n")]
    [InlineData("   ", "a", 1, "p", "n")]
    [InlineData("nom", "a", -1, "p", "n")]
    [InlineData("nom", "a", 21, "p", "n")]
    [InlineData("nom", "a", null, "p", "n")]
    public async Task Une_fiche_invalide_est_refusee(string name, string address, int? beds, string parking, string notes)
    {
        var response = await (await app.ClientsAsync())["Masquence"].PutAsync("/api/places/mine", new PlaceUpdate(name, address, beds, parking, notes));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Les_textes_trop_longs_sont_refuses()
    {
        var masquence = (await app.ClientsAsync())["Masquence"];
        Assert.Equal(HttpStatusCode.BadRequest, (await masquence.PutAsync("/api/places/mine", Valid(new string('a', 61)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await masquence.PutAsync("/api/places/mine", new PlaceUpdate("n", new string('a', 201), 1, "", ""))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await masquence.PutAsync("/api/places/mine", new PlaceUpdate("n", "", 1, new string('a', 201), ""))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await masquence.PutAsync("/api/places/mine", new PlaceUpdate("n", "", 1, "", new string('a', 501)))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await masquence.PutAsync("/api/places/mine", new PlaceUpdate(new string('a', 60), new string('a', 200), 20, new string('a', 200), new string('a', 500)))).StatusCode);
    }
}

public class SoireeTests(FapApp app) : IClassFixture<FapApp>
{
    private static readonly string[] Trio = ["Mammouth", "Rider", "Quent"];

    [Fact]
    public async Task Tout_ce_qui_touche_une_soiree_exige_une_date_calee()
    {
        var clients = await app.ClientsAsync();
        var open = await Soirees.OpenAsync(app, "Rider", weeks: 1);
        var riderId = await Soirees.IdOfAsync(app, "Rider");

        Assert.Equal(HttpStatusCode.Conflict, (await clients["Rider"].PutAsync($"/api/polls/{open.Id}/host", new HostUpdate(riderId))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await clients["Rider"].PutAsync($"/api/polls/{open.Id}/guests", new GuestsUpdate(1))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await clients["Rider"].PostAsync($"/api/polls/{open.Id}/items", new NewItem("Chips"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await clients["Rider"].PutAsync("/api/polls/99999/host", new HostUpdate(riderId))).StatusCode);

        Assert.Null(open.HostId);
        Assert.Null(open.SuggestedHostId);
        Assert.Empty(open.Guests);
        Assert.Empty(open.Items);
    }

    [Fact]
    public async Task N_importe_quel_membre_designe_ou_retire_l_hote()
    {
        var clients = await app.ClientsAsync();
        var poll = await Soirees.LockedAsync(app, "Mammouth", 2, Trio);
        var quentId = await Soirees.IdOfAsync(app, "Quent");

        // Personne n'a encore reçu : le plus petit identifiant des présents est suggéré.
        Assert.Null(poll.HostId);
        Assert.Equal(await Soirees.IdOfAsync(app, "Mammouth"), poll.SuggestedHostId);

        // Kiki n'est pas présent et n'est pas le créateur : elle peut quand même décider.
        var withHost = await (await clients["Kiki"].PutAsync($"/api/polls/{poll.Id}/host", new HostUpdate(quentId))).ReadAsync<PollDto>();
        Assert.Equal(quentId, withHost.HostId);
        Assert.Equal(quentId, (await clients["Rider"].GetAsync<PollDto>($"/api/polls/{poll.Id}")).HostId);

        var cleared = await (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/host", new HostUpdate(null))).ReadAsync<PollDto>();
        Assert.Null(cleared.HostId);

        Assert.Equal(HttpStatusCode.BadRequest, (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/host", new HostUpdate(9999))).StatusCode);
    }

    [Fact]
    public async Task Les_invites_se_declarent_par_membre_sans_toucher_au_seuil()
    {
        var clients = await app.ClientsAsync();
        var poll = await Soirees.LockedAsync(app, "Rider", 3, Trio);
        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");

        await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(2));
        var result = await (await clients["Kiki"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(1))).ReadAsync<PollDto>();
        Assert.Equal([new GuestDto(riderId, 2), new GuestDto(kikiId, 1)], result.Guests.OrderBy(g => g.MemberId == riderId ? 0 : 1));

        // Remplacer ne cumule pas.
        var replaced = await (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(4))).ReadAsync<PollDto>();
        Assert.Equal(4, replaced.Guests.Single(g => g.MemberId == riderId).Count);

        // 0 supprime la ligne.
        var removed = await (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(0))).ReadAsync<PollDto>();
        Assert.DoesNotContain(removed.Guests, g => g.MemberId == riderId);

        Assert.Equal(HttpStatusCode.BadRequest, (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(10))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(-1))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/guests", new GuestsUpdate(9))).StatusCode);

        // Les invités ne comptent pas parmi les présents.
        var final = await clients["Rider"].GetAsync<PollDto>($"/api/polls/{poll.Id}");
        Assert.Equal(PollStatus.Locked, final.Status);
        Assert.Equal(3, final.Slots[0].Votes.Count(v => v.Answer != VoteAnswer.No));
    }

    [Fact]
    public async Task Qui_amene_quoi_s_attribue_et_se_desiste()
    {
        var clients = await app.ClientsAsync();
        var poll = await Soirees.LockedAsync(app, "Rider", 4, Trio);
        var quentId = await Soirees.IdOfAsync(app, "Quent");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");

        var added = await (await clients["Quent"].PostAsync($"/api/polls/{poll.Id}/items", new NewItem("  Chips "))).ReadAsync<PollDto>();
        var item = added.Items.Single();
        Assert.Equal("Chips", item.Label);
        Assert.Null(item.MemberId);
        Assert.Equal(quentId, item.CreatedById);

        // N'importe qui peut attribuer à n'importe qui, puis se désister.
        var assigned = await (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/items/{item.Id}", new ItemAssign(kikiId))).ReadAsync<PollDto>();
        Assert.Equal(kikiId, assigned.Items.Single().MemberId);
        var freed = await (await clients["Kiki"].PutAsync($"/api/polls/{poll.Id}/items/{item.Id}", new ItemAssign(null))).ReadAsync<PollDto>();
        Assert.Null(freed.Items.Single().MemberId);

        Assert.Equal(HttpStatusCode.BadRequest, (await clients["Kiki"].PutAsync($"/api/polls/{poll.Id}/items/{item.Id}", new ItemAssign(9999))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await clients["Kiki"].PutAsync($"/api/polls/{poll.Id}/items/99999", new ItemAssign(kikiId))).StatusCode);
    }

    [Fact]
    public async Task Seuls_le_createur_de_la_ligne_et_l_admin_la_suppriment()
    {
        var clients = await app.ClientsAsync();
        var poll = await Soirees.LockedAsync(app, "Rider", 5, Trio);

        var first = (await (await clients["Quent"].PostAsync($"/api/polls/{poll.Id}/items", new NewItem("Bières"))).ReadAsync<PollDto>()).Items.Single();

        Assert.Equal(HttpStatusCode.Forbidden, (await clients["Rider"].DeleteAsync($"/api/polls/{poll.Id}/items/{first.Id}")).StatusCode);
        var afterOwner = await (await clients["Quent"].DeleteAsync($"/api/polls/{poll.Id}/items/{first.Id}")).ReadAsync<PollDto>();
        Assert.Empty(afterOwner.Items);

        var second = (await (await clients["Quent"].PostAsync($"/api/polls/{poll.Id}/items", new NewItem("Pizzas"))).ReadAsync<PollDto>()).Items.Single();
        var afterAdmin = await (await clients["Masquence"].DeleteAsync($"/api/polls/{poll.Id}/items/{second.Id}")).ReadAsync<PollDto>();
        Assert.Empty(afterAdmin.Items);

        Assert.Equal(HttpStatusCode.NotFound, (await clients["Quent"].DeleteAsync($"/api/polls/{poll.Id}/items/{second.Id}")).StatusCode);
    }

    [Fact]
    public async Task Une_ligne_est_limitee_en_longueur_et_en_nombre()
    {
        var clients = await app.ClientsAsync();
        var poll = await Soirees.LockedAsync(app, "Rider", 6, Trio);
        var rider = clients["Rider"];

        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync($"/api/polls/{poll.Id}/items", new NewItem("  "))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync($"/api/polls/{poll.Id}/items", new NewItem(new string('a', 81)))).StatusCode);

        for (var i = 0; i < 50; i++)
        {
            (await rider.PostAsync($"/api/polls/{poll.Id}/items", new NewItem($"Ligne {i}"))).EnsureSuccessStatusCode();
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync($"/api/polls/{poll.Id}/items", new NewItem("De trop"))).StatusCode);
    }
}

/// <summary>Chaque test fait avancer l'horloge de l'API : cette classe garde sa base à elle.</summary>
public class SoireeHistoryTests(FapApp app) : IClassFixture<FapApp>
{
    private static readonly string[] Trio = ["Mammouth", "Rider", "Quent"];

    [Fact]
    public async Task L_historique_ne_garde_que_les_soirees_calees_et_passees()
    {
        app.Time.Now = DateTimeOffset.UtcNow;
        var clients = await app.ClientsAsync();
        var riderId = await Soirees.IdOfAsync(app, "Rider");

        var older = await Soirees.LockedAsync(app, "Rider", 1, Trio);
        var recent = await Soirees.LockedAsync(app, "Rider", 2, "Masquence", "Kiki", "Quent");
        var future = await Soirees.LockedAsync(app, "Rider", 10, Trio);
        var open = await Soirees.OpenAsync(app, "Rider", 1);
        var cancelled = await Soirees.LockedAsync(app, "Rider", 1, Trio);
        await clients["Rider"].DeleteAsync($"/api/polls/{cancelled.Id}");

        await clients["Rider"].PutAsync($"/api/polls/{older.Id}/host", new HostUpdate(riderId));
        await clients["Rider"].PutAsync($"/api/polls/{older.Id}/guests", new GuestsUpdate(2));
        await clients["Mammouth"].PutAsync($"/api/polls/{older.Id}/guests", new GuestsUpdate(1));

        // Avant la date, rien n'est passé.
        Assert.Empty(await clients["Rider"].GetAsync<HistoryEventDto[]>("/api/events/history"));

        app.Time.Now = DateTimeOffset.UtcNow.AddDays(100);
        var history = await clients["Kiki"].GetAsync<HistoryEventDto[]>("/api/events/history");

        Assert.Equal([recent.Id, older.Id], history.Select(h => h.PollId));
        Assert.DoesNotContain(history, h => h.PollId == future.Id || h.PollId == open.Id || h.PollId == cancelled.Id);

        var olderEntry = history[1];
        Assert.Equal("Soirée", olderEntry.Title);
        Assert.Equal(FapApp.FutureFriday(1), olderEntry.Date);
        Assert.Equal(DayPart.Evening, olderEntry.Part);
        Assert.Equal(riderId, olderEntry.HostId);
        Assert.Equal(3, olderEntry.GuestCount);
        Assert.Equal(
            [await Soirees.IdOfAsync(app, "Mammouth"), riderId, await Soirees.IdOfAsync(app, "Quent")],
            olderEntry.AttendeeIds);

        Assert.Null(history[0].HostId);
        Assert.Equal(0, history[0].GuestCount);
    }

}

/// <summary>Base à part : les soirées passées des autres tests fausseraient la rotation.</summary>
public class SoireeRotationTests(FapApp app) : IClassFixture<FapApp>
{
    private static readonly string[] Trio = ["Mammouth", "Rider", "Quent"];

    [Fact]
    public async Task L_hote_suggere_tourne_selon_les_soirees_passees()
    {
        app.Time.Now = DateTimeOffset.UtcNow;
        var clients = await app.ClientsAsync();
        var ids = new Dictionary<string, int>();
        foreach (var name in Trio) ids[name] = await Soirees.IdOfAsync(app, name);

        // Rider a reçu en premier, puis Mammouth, puis Quent : le tour revient à Rider.
        foreach (var (name, weeks) in new[] { ("Rider", 1), ("Mammouth", 2), ("Quent", 3) })
        {
            var past = await Soirees.LockedAsync(app, "Kiki", weeks, "Kiki", "Masquence", name);
            await clients["Kiki"].PutAsync($"/api/polls/{past.Id}/host", new HostUpdate(ids[name]));
        }

        var upcoming = await Soirees.LockedAsync(app, "Kiki", 10, Trio);

        // Les soirées ne sont pas encore passées : personne n'a "déjà reçu", Mammouth a le plus petit identifiant.
        var before = await clients["Kiki"].GetAsync<PollDto>($"/api/polls/{upcoming.Id}");
        Assert.Equal(ids["Mammouth"], before.SuggestedHostId);

        app.Time.Now = DateTimeOffset.UtcNow.AddDays(100);
        var after = await clients["Kiki"].GetAsync<PollDto>($"/api/polls/{upcoming.Id}");
        Assert.Equal(ids["Rider"], after.SuggestedHostId);

        // Valider la suggestion ne la déplace pas tant que la soirée n'est pas passée.
        await clients["Kiki"].PutAsync($"/api/polls/{upcoming.Id}/host", new HostUpdate(ids["Rider"]));
        var chosen = await clients["Kiki"].GetAsync<PollDto>($"/api/polls/{upcoming.Id}");
        Assert.Equal(ids["Rider"], chosen.HostId);
        Assert.Equal(ids["Rider"], chosen.SuggestedHostId);
    }
}
