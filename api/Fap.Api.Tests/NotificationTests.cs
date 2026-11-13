using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;
using Microsoft.Extensions.DependencyInjection;

namespace Fap.Api.Tests;

public class NotificationTests(FapApp app) : IClassFixture<FapApp>
{
    private static string EndpointOf(string member) => $"https://push.test/{member}";

    private async Task<int> SubscribeAsync(string member)
    {
        var client = (await app.ClientsAsync())[member];
        var body = new SubscribeRequest(EndpointOf(member), new SubscriptionKeys("cle-p256dh", "cle-auth"));
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/push/subscriptions", body)).StatusCode);
        return (await client.GetAsync<MemberDto>("/api/me")).Id;
    }

    private async Task<PollDto> CreatePollAsync(string creator, int weeks, string title = "Soirée")
    {
        var slots = new List<SlotRef> { new(FapApp.FutureFriday(weeks), DayPart.Evening) };
        var response = await (await app.ClientsAsync())[creator].PostAsync("/api/polls", new CreatePoll(title, slots));
        return await response.ReadAsync<PollDto>();
    }

    private async Task VoteAsync(string member, PollDto poll, VoteAnswer answer)
    {
        var votes = new VotesUpdate([new VoteItem(poll.Slots[0].Id, answer)]);
        (await (await app.ClientsAsync())[member].PutAsync($"/api/polls/{poll.Id}/votes", votes)).EnsureSuccessStatusCode();
    }

    private async Task<int> RunRemindersAsync()
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<Reminders>().RunAsync();
    }

    [Fact]
    public async Task L_API_expose_sa_cle_publique_et_refuse_un_abonnement_douteux()
    {
        var kiki = (await app.ClientsAsync())["Kiki"];
        Assert.NotEmpty((await kiki.GetAsync<PushKeyDto>("/api/push/key")).PublicKey);

        var notHttps = new SubscribeRequest("http://push.test/kiki", new SubscriptionKeys("a", "b"));
        Assert.Equal(HttpStatusCode.BadRequest, (await kiki.PostAsync("/api/push/subscriptions", notHttps)).StatusCode);
    }

    [Fact]
    public async Task Un_nouveau_sondage_previent_les_autres_et_la_date_calee_aussi()
    {
        var kikiId = await SubscribeAsync("Kiki");
        var riderId = await SubscribeAsync("Rider");
        app.Pushes.Sent.Clear();

        var poll = await CreatePollAsync("Rider", weeks: 1, title: "Raclette");

        var created = Assert.Single(app.Pushes.Sent, p => p.MemberId == kikiId);
        Assert.Equal("Nouveau sondage : Raclette", created.Message.Title);
        Assert.Contains("Rider", created.Message.Body);
        Assert.Equal($"/sondages/{poll.Id}", created.Message.Url);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == riderId);

        // Tout le monde répond, Kiki en dernier : c'est Rider qu'on prévient que c'est calé.
        app.Pushes.Sent.Clear();
        foreach (var member in new[] { "Masquence", "Mammouth", "Rider", "Quent", "Kiki" })
        {
            await VoteAsync(member, poll, VoteAnswer.Yes);
        }

        var locked = Assert.Single(app.Pushes.Sent, p => p.MemberId == riderId);
        Assert.Equal("C'est calé : Raclette", locked.Message.Title);
        Assert.Contains("· soir", locked.Message.Body);
        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == kikiId);
    }

    [Fact]
    public async Task Un_abonnement_revoque_est_oublie()
    {
        var quentId = await SubscribeAsync("Quent");
        app.Pushes.Gone.Add(EndpointOf("Quent"));
        await CreatePollAsync("Mammouth", weeks: 2);

        // Le navigateur l'accepte à nouveau, mais l'API l'a supprimé entre-temps.
        app.Pushes.Gone.Clear();
        app.Pushes.Sent.Clear();
        await CreatePollAsync("Mammouth", weeks: 3);

        Assert.DoesNotContain(app.Pushes.Sent, p => p.MemberId == quentId);
    }

    [Fact]
    public async Task Les_retardataires_sont_relances_une_fois_par_jour_des_le_lendemain()
    {
        var mammouthId = await SubscribeAsync("Mammouth");
        var poll = await CreatePollAsync("Masquence", weeks: 4, title: "Barbecue");
        IEnumerable<PushMessage> RemindersForMammouth() => app.Pushes.Sent
            .Where(p => p.MemberId == mammouthId && p.Message.Title == "On t'attend")
            .Select(p => p.Message);

        // Le jour même, le sondage vient d'être annoncé : pas de relance.
        app.Pushes.Sent.Clear();
        await RunRemindersAsync();
        Assert.DoesNotContain(RemindersForMammouth(), m => m.Url == $"/sondages/{poll.Id}" || m.Body.Contains("Barbecue"));

        // Le lendemain : une relance, et une seule même si la tâche repasse.
        app.Time.Now = app.Time.Now.AddDays(1);
        app.Pushes.Sent.Clear();
        Assert.True(await RunRemindersAsync() > 0);
        Assert.Single(RemindersForMammouth());
        Assert.Equal(0, await RunRemindersAsync());
        Assert.Single(RemindersForMammouth());

        // Une fois qu'il a répondu partout, on le laisse tranquille.
        foreach (var open in await (await app.ClientsAsync())["Mammouth"].GetAsync<PollDto[]>("/api/polls"))
        {
            if (open.Status == PollStatus.Open) await VoteAsync("Mammouth", open, VoteAnswer.No);
        }

        app.Time.Now = app.Time.Now.AddDays(1);
        app.Pushes.Sent.Clear();
        await RunRemindersAsync();
        Assert.Empty(RemindersForMammouth());
    }
}
