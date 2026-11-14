using System.Net;
using Fap.Api.Features;

namespace Fap.Api.Tests;

public class GiftRulesTests
{
    [Theory]
    [InlineData(100, 25)]
    [InlineData(101, 26)]
    [InlineData(99, 25)]
    [InlineData(1, 1)]
    [InlineData(4, 1)]
    [InlineData(5, 2)]
    [InlineData(5000, 1250)]
    public void La_part_est_le_montant_divise_par_quatre_arrondi_a_l_euro_superieur(int amount, int share) =>
        Assert.Equal(share, GiftRules.Share(amount));
}

public class GiftTests(FapApp app) : IClassFixture<FapApp>
{
    private async Task<HttpClient> As(string name) => (await app.ClientsAsync())[name];

    private async Task<GiftDto> OpenAsync(string buyer, string forMember, int amount = 100, string title = "Enceinte")
    {
        var forId = await Soirees.IdOfAsync(app, forMember);
        return await (await (await As(buyer)).PostAsync("/api/gifts", new NewGift(forId, title, amount))).ReadAsync<GiftDto>();
    }

    [Fact]
    public async Task L_acheteur_ouvre_la_cagnotte_et_les_trois_autres_doivent_chacun_une_part()
    {
        await GroupTools.SubscribeAllAsync(app);
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        var riderId = await Soirees.IdOfAsync(app, "Rider");

        app.Pushes.Sent.Clear();
        var gift = await OpenAsync("Rider", "Kiki", 101);

        Assert.Equal(riderId, gift.BuyerId);
        Assert.Equal(26, gift.Share);
        Assert.Equal(3, gift.Shares.Count);
        Assert.DoesNotContain(gift.Shares, s => s.MemberId == kikiId || s.MemberId == riderId);
        Assert.All(gift.Shares, s => Assert.False(s.Paid));

        // Les 3 qui doivent une part sont prévenus, ni le fêté ni l'acheteur.
        Assert.Equal(3, app.Pushes.Sent.Count);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == kikiId || p.MemberId == riderId);
    }

    [Fact]
    public async Task Le_fete_ne_voit_rien_ni_dans_la_liste_ni_par_les_routes_ni_par_notification()
    {
        await GroupTools.SubscribeAllAsync(app);
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        app.Pushes.Sent.Clear();
        var gift = await OpenAsync("Quent", "Kiki", 80, "Surprise");
        var secret = await OpenAsync("Quent", "Kiki", 40, "Autre surprise");

        var kiki = await As("Kiki");
        Assert.DoesNotContain(await kiki.GetAsync<GiftDto[]>("/api/gifts"), g => g.ForMemberId == kikiId);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == kikiId);

        // Toutes les routes répondent 404, comme si la cagnotte n'existait pas.
        var quentId = await Soirees.IdOfAsync(app, "Quent");
        var missing = (await kiki.PutAsync("/api/gifts/99999/shares/1", new { paid = true })).StatusCode;
        Assert.Equal(HttpStatusCode.NotFound, missing);
        Assert.Equal(missing, (await kiki.PutAsync($"/api/gifts/{gift.Id}/shares/{gift.Shares[0].MemberId}", new { paid = true })).StatusCode);
        Assert.Equal(missing, (await kiki.PutAsync($"/api/gifts/{gift.Id}/shares/{kikiId}", new { paid = true })).StatusCode);
        Assert.Equal(missing, (await kiki.PostAsync($"/api/gifts/{gift.Id}/close", new { })).StatusCode);
        Assert.Equal(missing, (await kiki.DeleteAsync($"/api/gifts/{gift.Id}")).StatusCode);

        // Même l'admin, s'il est le fêté.
        var forAdmin = await OpenAsync("Quent", "Masquence", 60, "Pour l'admin");
        var admin = await As("Masquence");
        Assert.DoesNotContain(await admin.GetAsync<GiftDto[]>("/api/gifts"), g => g.Id == forAdmin.Id);
        Assert.Equal(missing, (await admin.DeleteAsync($"/api/gifts/{forAdmin.Id}")).StatusCode);

        // Et rien n'a bougé pour ceux qui la voient.
        var seen = (await (await As("Mammouth")).GetAsync<GiftDto[]>("/api/gifts")).Single(g => g.Id == secret.Id);
        Assert.False(seen.Closed);
        Assert.Equal(quentId, seen.BuyerId);
    }

    [Fact]
    public async Task On_ne_peut_pas_ouvrir_une_cagnotte_pour_soi_et_les_champs_sont_valides()
    {
        var rider = await As("Rider");
        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");

        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/gifts", new NewGift(riderId, "Pour moi", 50))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/gifts", new NewGift(kikiId, " ", 50))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/gifts", new NewGift(kikiId, new string('x', 81), 50))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/gifts", new NewGift(kikiId, "Cadeau", 0))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/gifts", new NewGift(kikiId, "Cadeau", 5001))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/gifts", new NewGift(99999, "Cadeau", 50))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await rider.PostAsync("/api/gifts", new NewGift(kikiId, "Cadeau", 5000))).StatusCode);
    }

    [Fact]
    public async Task L_acheteur_coche_toutes_les_parts_et_chacun_seulement_la_sienne()
    {
        var gift = await OpenAsync("Mammouth", "Kiki", 90);
        var debtors = gift.Shares.Select(s => s.MemberId).ToList();
        var names = new Dictionary<int, string>();
        foreach (var name in new[] { "Masquence", "Rider", "Quent" }) names[await Soirees.IdOfAsync(app, name)] = name;
        var first = debtors[0];
        var second = debtors[1];

        // Un débiteur coche sa part, mais pas celle d'un autre.
        var self = await As(names[first]);
        Assert.Equal(HttpStatusCode.OK, (await self.PutAsync($"/api/gifts/{gift.Id}/shares/{first}", new { paid = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await self.PutAsync($"/api/gifts/{gift.Id}/shares/{second}", new { paid = true })).StatusCode);

        // L'acheteur coche celle qu'il veut, et peut décocher.
        var buyer = await As("Mammouth");
        var checkedBoth = await (await buyer.PutAsync($"/api/gifts/{gift.Id}/shares/{second}", new { paid = true })).ReadAsync<GiftDto>();
        Assert.Equal(2, checkedBoth.Shares.Count(s => s.Paid));
        var unchecked1 = await (await buyer.PutAsync($"/api/gifts/{gift.Id}/shares/{first}", new { paid = false })).ReadAsync<GiftDto>();
        Assert.Equal(1, unchecked1.Shares.Count(s => s.Paid));

        // Ni l'acheteur ni le fêté n'ont de part à cocher.
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        Assert.Equal(HttpStatusCode.NotFound, (await buyer.PutAsync($"/api/gifts/{gift.Id}/shares/{kikiId}", new { paid = true })).StatusCode);
    }

    [Fact]
    public async Task Seuls_l_acheteur_et_l_admin_closent_ou_suppriment()
    {
        var closing = await OpenAsync("Mammouth", "Kiki", 50, "À clore");
        var deleting = await OpenAsync("Mammouth", "Kiki", 50, "À supprimer");
        var adminCloses = await OpenAsync("Mammouth", "Rider", 50, "Clos par l'admin");
        var someone = await As("Quent");

        Assert.Equal(HttpStatusCode.Forbidden, (await someone.PostAsync($"/api/gifts/{closing.Id}/close", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await someone.DeleteAsync($"/api/gifts/{deleting.Id}")).StatusCode);

        var buyer = await As("Mammouth");
        Assert.True((await (await buyer.PostAsync($"/api/gifts/{closing.Id}/close", new { })).ReadAsync<GiftDto>()).Closed);
        Assert.Equal(HttpStatusCode.NoContent, (await buyer.DeleteAsync($"/api/gifts/{deleting.Id}")).StatusCode);
        Assert.DoesNotContain(await buyer.GetAsync<GiftDto[]>("/api/gifts"), g => g.Id == deleting.Id);

        Assert.True((await (await (await As("Masquence")).PostAsync($"/api/gifts/{adminCloses.Id}/close", new { })).ReadAsync<GiftDto>()).Closed);

        // Une cagnotte close ne se coche plus.
        var share = closing.Shares[0].MemberId;
        Assert.Equal(HttpStatusCode.Conflict, (await buyer.PutAsync($"/api/gifts/{closing.Id}/shares/{share}", new { paid = true })).StatusCode);
    }
}
