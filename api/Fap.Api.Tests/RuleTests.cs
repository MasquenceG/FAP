using System.Net;
using Fap.Api.Features;

namespace Fap.Api.Tests;

/// <summary>Outils communs aux tests de la vie du groupe : abonnements push par membre.</summary>
internal static class GroupTools
{
    public static async Task<int> SubscribeAsync(FapApp app, string member)
    {
        var client = (await app.ClientsAsync())[member];
        var body = new SubscribeRequest($"https://push.test/{member}", new SubscriptionKeys("cle-p256dh", "cle-auth"));
        (await client.PostAsync("/api/push/subscriptions", body)).EnsureSuccessStatusCode();
        return await Soirees.IdOfAsync(app, member);
    }

    public static async Task SubscribeAllAsync(FapApp app)
    {
        foreach (var name in new[] { "Masquence", "Mammouth", "Rider", "Quent", "Kiki" }) await SubscribeAsync(app, name);
    }
}

public class RuleTests(FapApp app) : IClassFixture<FapApp>
{
    private async Task<HttpClient> As(string name) => (await app.ClientsAsync())[name];

    private async Task<RulesDto> AddAsync(string text) =>
        await (await (await As("Masquence")).PostAsync("/api/rules", new RuleText(text))).ReadAsync<RulesDto>();

    private async Task<List<RuleDto>> CurrentRulesAsync() =>
        (await (await As("Rider")).GetAsync<RulesDto>("/api/rules")).Rules.ToList();

    private async Task<HttpResponseMessage> OrderAsync(string who, IEnumerable<int> ids) =>
        await (await As(who)).PutAsync("/api/rules/order", new RuleOrder(ids.ToList()));

    [Fact]
    public async Task L_admin_ajoute_en_dernier_et_les_quatre_autres_sont_prevenus_et_tout_le_monde_lit()
    {
        await GroupTools.SubscribeAllAsync(app);
        var masquenceId = await Soirees.IdOfAsync(app, "Masquence");

        app.Pushes.Sent.Clear();
        var added = await AddAsync("  Personne ne reste seul  ");

        Assert.Equal("Personne ne reste seul", added.Rules.Last().Text);
        Assert.Equal(4, app.Pushes.Sent.Count);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == masquenceId);
        Assert.All(app.Pushes.Sent, p => Assert.Equal("Personne ne reste seul", p.Message.Body));

        await AddAsync("Celui qui a la déter fait");
        var rules = await (await As("Kiki")).GetAsync<RulesDto>("/api/rules");
        Assert.Equal(["Personne ne reste seul", "Celui qui a la déter fait"], rules.Rules.TakeLast(2).Select(r => r.Text));
    }

    [Fact]
    public async Task Un_non_admin_ne_peut_ni_ajouter_ni_modifier_ni_supprimer_ni_ordonner()
    {
        var rule = (await AddAsync("Pas de spoil")).Rules.Last();
        var ids = (await CurrentRulesAsync()).Select(r => r.Id).ToList();

        var kiki = await As("Kiki");
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.PostAsync("/api/rules", new RuleText("Intrus"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.PutAsync($"/api/rules/{rule.Id}", new RuleText("Intrus"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.DeleteAsync($"/api/rules/{rule.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await OrderAsync("Kiki", ids)).StatusCode);

        Assert.Equal("Pas de spoil", (await CurrentRulesAsync()).Single(r => r.Id == rule.Id).Text);
    }

    [Fact]
    public async Task Le_texte_est_valide_a_l_ajout_et_a_la_modification()
    {
        var rule = (await AddAsync("Texte valide")).Rules.Last();
        var admin = await As("Masquence");

        foreach (var bad in new[] { "  ", new string('x', 141) })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync("/api/rules", new RuleText(bad))).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsync($"/api/rules/{rule.Id}", new RuleText(bad))).StatusCode);
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync("/api/rules", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync("/api/rules", new RuleText(new string('x', 140)))).StatusCode);
        Assert.Equal("Texte valide", (await CurrentRulesAsync()).Single(r => r.Id == rule.Id).Text);
    }

    [Fact]
    public async Task L_admin_modifie_le_texte_sans_bouger_la_position_et_sans_prevenir_personne()
    {
        await GroupTools.SubscribeAllAsync(app);
        var rule = (await AddAsync("Chacun son tour")).Rules.Last();

        app.Pushes.Sent.Clear();
        var admin = await As("Masquence");
        var edited = await (await admin.PutAsync($"/api/rules/{rule.Id}", new RuleText(" Chacun son tour, sauf Quent "))).ReadAsync<RulesDto>();

        var updated = edited.Rules.Single(r => r.Id == rule.Id);
        Assert.Equal("Chacun son tour, sauf Quent", updated.Text);
        Assert.Equal(rule.Position, updated.Position);
        Assert.Empty(app.Pushes.Sent);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PutAsync("/api/rules/99999", new RuleText("Fantôme"))).StatusCode);
    }

    [Fact]
    public async Task L_admin_supprime_un_commandement_sans_prevenir_personne()
    {
        await GroupTools.SubscribeAllAsync(app);
        var rule = (await AddAsync("Règle éphémère")).Rules.Last();

        app.Pushes.Sent.Clear();
        var admin = await As("Masquence");
        var after = await (await admin.DeleteAsync($"/api/rules/{rule.Id}")).ReadAsync<RulesDto>();

        Assert.DoesNotContain(after.Rules, r => r.Id == rule.Id);
        Assert.Empty(app.Pushes.Sent);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.DeleteAsync($"/api/rules/{rule.Id}")).StatusCode);
    }

    [Fact]
    public async Task L_admin_redefinit_l_ordre_et_un_nouveau_commandement_arrive_en_dernier()
    {
        await AddAsync("Ordre A");
        await AddAsync("Ordre B");
        var before = await CurrentRulesAsync();
        Assert.Equal(before.OrderBy(r => r.Position).ThenBy(r => r.Id).Select(r => r.Id), before.Select(r => r.Id));

        var reversed = before.Select(r => r.Id).Reverse().ToList();
        app.Pushes.Sent.Clear();
        var after = await (await OrderAsync("Masquence", reversed)).ReadAsync<RulesDto>();

        Assert.Equal(reversed, after.Rules.Select(r => r.Id));
        Assert.Equal(Enumerable.Range(1, reversed.Count), after.Rules.Select(r => r.Position));
        Assert.Equal(reversed, (await CurrentRulesAsync()).Select(r => r.Id));
        Assert.Empty(app.Pushes.Sent);

        var added = await AddAsync("Ordre C");
        Assert.Equal("Ordre C", added.Rules.Last().Text);
        Assert.Equal(reversed, added.Rules.Take(reversed.Count).Select(r => r.Id));
    }

    [Fact]
    public async Task La_liste_d_ordre_doit_etre_exacte()
    {
        await AddAsync("Exact A");
        await AddAsync("Exact B");
        var ids = (await CurrentRulesAsync()).Select(r => r.Id).ToList();

        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Skip(1))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Append(99999))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Skip(1).Append(99999))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Skip(1).Append(ids[1]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await (await As("Masquence")).PutAsync("/api/rules/order", new { })).StatusCode);
        Assert.Equal(ids, (await CurrentRulesAsync()).Select(r => r.Id));
    }
}

/// <summary>À part : le plafond de 50 commandements se partage la base de la classe entière.</summary>
public class RuleLimitTests(FapApp app) : IClassFixture<FapApp>
{
    [Fact]
    public async Task Les_commandements_sont_plafonnes_a_cinquante()
    {
        var admin = (await app.ClientsAsync())["Masquence"];
        var count = (await admin.GetAsync<RulesDto>("/api/rules")).Rules.Count;
        for (var i = count; i < 50; i++) (await admin.PostAsync("/api/rules", new RuleText($"Règle {i}"))).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsync("/api/rules", new RuleText("La cinquante et unième"))).StatusCode);
    }
}