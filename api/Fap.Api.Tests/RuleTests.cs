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

    private async Task<RulesDto> ProposeAsync(string author, string text, int? ruleId = null) =>
        await (await (await As(author)).PostAsync("/api/rules/proposals", new NewProposal(ruleId, text))).ReadAsync<RulesDto>();

    private async Task<RulesDto> AcceptNewAsync(string text)
    {
        var proposal = (await ProposeAsync("Kiki", text)).Proposals.Last();
        return await (await (await As("Masquence")).PostAsync($"/api/rules/proposals/{proposal.Id}/accept", new { })).ReadAsync<RulesDto>();
    }

    [Fact]
    public async Task Une_proposition_nouvelle_est_acceptee_en_fin_de_liste_et_previent_les_quatre_autres()
    {
        await GroupTools.SubscribeAllAsync(app);
        var masquenceId = await Soirees.IdOfAsync(app, "Masquence");

        app.Pushes.Sent.Clear();
        var proposed = await ProposeAsync("Kiki", "Personne ne reste seul");
        var proposal = Assert.Single(proposed.Proposals, p => p.Text == "Personne ne reste seul");
        Assert.Null(proposal.RuleId);
        // Seul l'admin est prévenu d'une nouvelle proposition.
        Assert.Equal(masquenceId, Assert.Single(app.Pushes.Sent).MemberId);

        app.Pushes.Sent.Clear();
        var accepted = await (await (await As("Masquence")).PostAsync($"/api/rules/proposals/{proposal.Id}/accept", new { })).ReadAsync<RulesDto>();

        Assert.DoesNotContain(accepted.Proposals, p => p.Id == proposal.Id);
        Assert.Equal("Personne ne reste seul", accepted.Rules.Last().Text);
        Assert.Equal(4, app.Pushes.Sent.Count);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == masquenceId);
        Assert.All(app.Pushes.Sent, p => Assert.Equal("Personne ne reste seul", p.Message.Body));

        await AcceptNewAsync("Celui qui a la déter fait");
        var rules = (await (await As("Rider")).GetAsync<RulesDto>("/api/rules")).Rules;
        Assert.Equal(["Personne ne reste seul", "Celui qui a la déter fait"], rules.TakeLast(2).Select(r => r.Text));
    }

    [Fact]
    public async Task L_admin_qui_propose_ne_se_notifie_pas_lui_meme()
    {
        await GroupTools.SubscribeAllAsync(app);
        app.Pushes.Sent.Clear();
        await ProposeAsync("Masquence", "Le dernier arrivé paie sa tournée");
        Assert.Empty(app.Pushes.Sent);
    }

    [Fact]
    public async Task Une_modification_acceptee_remplace_le_texte_de_la_regle_visee()
    {
        var rules = await AcceptNewAsync("Chacun son tour");
        var rule = rules.Rules.Last();

        var proposal = (await ProposeAsync("Quent", "Chacun son tour, sauf Quent", rule.Id)).Proposals.Single(p => p.RuleId == rule.Id);
        var accepted = await (await (await As("Masquence")).PostAsync($"/api/rules/proposals/{proposal.Id}/accept", new { })).ReadAsync<RulesDto>();

        var updated = accepted.Rules.Single(r => r.Id == rule.Id);
        Assert.Equal("Chacun son tour, sauf Quent", updated.Text);
        Assert.Equal(rule.Position, updated.Position);
        Assert.DoesNotContain(accepted.Proposals, p => p.Id == proposal.Id);
    }

    [Fact]
    public async Task Un_refus_ne_laisse_aucune_trace_et_ne_previent_personne()
    {
        await GroupTools.SubscribeAllAsync(app);
        var proposal = (await ProposeAsync("Rider", "Interdit de parler boulot")).Proposals.Last();
        var before = (await (await As("Rider")).GetAsync<RulesDto>("/api/rules")).Rules.Count;

        app.Pushes.Sent.Clear();
        var rejected = await (await (await As("Masquence")).PostAsync($"/api/rules/proposals/{proposal.Id}/reject", new { })).ReadAsync<RulesDto>();

        Assert.DoesNotContain(rejected.Proposals, p => p.Id == proposal.Id);
        Assert.Equal(before, rejected.Rules.Count);
        Assert.Empty(app.Pushes.Sent);
        Assert.Equal(HttpStatusCode.NotFound, (await (await As("Masquence")).PostAsync($"/api/rules/proposals/{proposal.Id}/accept", new { })).StatusCode);
    }

    [Fact]
    public async Task Les_pouces_sont_consultatifs_et_se_retirent()
    {
        var proposal = (await ProposeAsync("Mammouth", "Le canapé est à celui qui arrive le premier")).Proposals.Last();
        var mammouthId = await Soirees.IdOfAsync(app, "Mammouth");

        // L'auteur peut donner son avis, comme les autres.
        await (await As("Mammouth")).PutAsync($"/api/rules/proposals/{proposal.Id}/opinion", new { inFavor = true });
        var after = await (await (await As("Rider")).PutAsync($"/api/rules/proposals/{proposal.Id}/opinion", new { inFavor = false })).ReadAsync<RulesDto>();
        var opinions = after.Proposals.Single(p => p.Id == proposal.Id).Opinions;
        Assert.Contains(opinions, o => o.MemberId == mammouthId && o.InFavor);
        Assert.Contains(opinions, o => o.MemberId != mammouthId && !o.InFavor);

        var withdrawn = await (await (await As("Rider")).PutAsync($"/api/rules/proposals/{proposal.Id}/opinion", new { inFavor = (bool?)null })).ReadAsync<RulesDto>();
        Assert.Single(withdrawn.Proposals.Single(p => p.Id == proposal.Id).Opinions);

        // Même une majorité contre ne supprime rien : la proposition reste jusqu'à la décision de l'admin.
        Assert.Contains(withdrawn.Proposals, p => p.Id == proposal.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await (await As("Rider")).PutAsync("/api/rules/proposals/99999/opinion", new { inFavor = true })).StatusCode);
    }

    [Fact]
    public async Task Seul_l_admin_tranche_et_supprime_et_seul_l_auteur_retire_sa_proposition()
    {
        var rules = await AcceptNewAsync("Pas de spoil");
        var rule = rules.Rules.Last();
        var proposal = (await ProposeAsync("Quent", "Pas de spoil, jamais")).Proposals.Last();

        var kiki = await As("Kiki");
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.PostAsync($"/api/rules/proposals/{proposal.Id}/accept", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.PostAsync($"/api/rules/proposals/{proposal.Id}/reject", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.DeleteAsync($"/api/rules/{rule.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kiki.DeleteAsync($"/api/rules/proposals/{proposal.Id}")).StatusCode);

        var withdrawn = await (await (await As("Quent")).DeleteAsync($"/api/rules/proposals/{proposal.Id}")).ReadAsync<RulesDto>();
        Assert.DoesNotContain(withdrawn.Proposals, p => p.Id == proposal.Id);
    }

    private async Task<List<RuleDto>> CurrentRulesAsync() =>
        (await (await As("Rider")).GetAsync<RulesDto>("/api/rules")).Rules.ToList();

    private async Task<HttpResponseMessage> OrderAsync(string who, IEnumerable<int> ids) =>
        await (await As(who)).PutAsync("/api/rules/order", new RuleOrder(ids.ToList()));

    [Fact]
    public async Task L_admin_redefinit_l_ordre_et_un_nouveau_commandement_arrive_en_dernier()
    {
        await AcceptNewAsync("Ordre A");
        await AcceptNewAsync("Ordre B");
        var before = await CurrentRulesAsync();
        Assert.Equal(before.OrderBy(r => r.Position).ThenBy(r => r.Id).Select(r => r.Id), before.Select(r => r.Id));

        var reversed = before.Select(r => r.Id).Reverse().ToList();
        app.Pushes.Sent.Clear();
        var response = await OrderAsync("Masquence", reversed);
        var after = await response.ReadAsync<RulesDto>();

        Assert.Equal(reversed, after.Rules.Select(r => r.Id));
        Assert.Equal(Enumerable.Range(1, reversed.Count), after.Rules.Select(r => r.Position));
        Assert.Equal(reversed, (await CurrentRulesAsync()).Select(r => r.Id));
        Assert.Empty(app.Pushes.Sent);

        var added = await AcceptNewAsync("Ordre C");
        Assert.Equal("Ordre C", added.Rules.Last().Text);
        Assert.Equal(reversed, added.Rules.Take(reversed.Count).Select(r => r.Id));
    }

    [Fact]
    public async Task Seul_l_admin_reordonne_et_la_liste_doit_etre_exacte()
    {
        await AcceptNewAsync("Exact A");
        await AcceptNewAsync("Exact B");
        var ids = (await CurrentRulesAsync()).Select(r => r.Id).ToList();

        Assert.Equal(HttpStatusCode.Forbidden, (await OrderAsync("Kiki", ids)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Skip(1))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Append(99999))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Skip(1).Append(99999))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OrderAsync("Masquence", ids.Skip(1).Append(ids[1]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await (await As("Masquence")).PutAsync("/api/rules/order", new { })).StatusCode);
        Assert.Equal(ids, (await CurrentRulesAsync()).Select(r => r.Id));
    }

    [Fact]
    public async Task Supprimer_une_regle_emporte_les_propositions_qui_la_visaient()
    {
        var rule = (await AcceptNewAsync("Règle éphémère")).Rules.Last();
        var amendment = (await ProposeAsync("Rider", "Règle presque éphémère", rule.Id)).Proposals.Last();
        var fresh = (await ProposeAsync("Rider", "Une autre idée")).Proposals.Last();

        var after = await (await (await As("Masquence")).DeleteAsync($"/api/rules/{rule.Id}")).ReadAsync<RulesDto>();

        Assert.DoesNotContain(after.Rules, r => r.Id == rule.Id);
        Assert.DoesNotContain(after.Proposals, p => p.Id == amendment.Id);
        Assert.Contains(after.Proposals, p => p.Id == fresh.Id);
    }
}

/// <summary>À part : la limite de 10 propositions en attente se partage la base de la classe entière.</summary>
public class RuleLimitTests(FapApp app) : IClassFixture<FapApp>
{
    private async Task<HttpClient> As(string name) => (await app.ClientsAsync())[name];

    [Fact]
    public async Task Les_propositions_sont_validees_et_plafonnees_a_dix()
    {
        var rider = await As("Rider");
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/rules/proposals", new NewProposal(null, "  "))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/rules/proposals", new NewProposal(null, new string('x', 141)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/rules/proposals", new NewProposal(99999, "Modif d'une règle fantôme"))).StatusCode);

        // La base est à elle seule dans ce test : on remplit jusqu'à la limite, puis ça refuse.
        var pending = (await rider.GetAsync<RulesDto>("/api/rules")).Proposals.Count;
        for (var i = pending; i < 10; i++) (await rider.PostAsync("/api/rules/proposals", new NewProposal(null, $"Idée {i}"))).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/rules/proposals", new NewProposal(null, "La onzième"))).StatusCode);
    }
}
