using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;

namespace Fap.Api.Tests;

public class PollTests(FapApp app) : IClassFixture<FapApp>
{
    private static readonly string[] Everyone = ["Masquence", "Mammouth", "Rider", "Quent", "Kiki"];

    /// <summary>Crée un sondage à deux créneaux : vendredi soir (A) et samedi soir (B).</summary>
    private async Task<PollDto> CreateAsync(string creator, int weeks)
    {
        var friday = FapApp.FutureFriday(weeks);
        var body = new CreatePoll("Soirée", [new SlotRef(friday, DayPart.Evening), new SlotRef(friday.AddDays(1), DayPart.Evening)]);
        var response = await (await app.ClientsAsync())[creator].PostAsync("/api/polls", body);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.ReadAsync<PollDto>();
    }

    private async Task<HttpResponseMessage> VoteAsync(string member, PollDto poll, VoteAnswer a, VoteAnswer b)
    {
        var votes = new VotesUpdate([new VoteItem(poll.Slots[0].Id, a), new VoteItem(poll.Slots[1].Id, b)]);
        return await (await app.ClientsAsync())[member].PutAsync($"/api/polls/{poll.Id}/votes", votes);
    }

    [Fact]
    public async Task Un_sondage_sans_creneau_ou_dans_le_passe_est_refuse()
    {
        var rider = (await app.ClientsAsync())["Rider"];
        var past = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-3);

        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/polls", new CreatePoll("Soirée", []))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/polls", new CreatePoll("Soirée", [new SlotRef(past, DayPart.Evening)]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/polls", new CreatePoll(" ", [new SlotRef(FapApp.FutureFriday(), DayPart.Evening)]))).StatusCode);
    }

    [Fact]
    public async Task La_date_se_verrouille_quand_tout_le_monde_a_repondu()
    {
        var poll = await CreateAsync("Rider", weeks: 1);
        Assert.Equal(5, poll.MissingMemberIds.Count);

        // A : 2 oui. B : 3 oui + 1 si besoin. B doit gagner.
        await VoteAsync("Masquence", poll, VoteAnswer.Yes, VoteAnswer.Yes);
        await VoteAsync("Mammouth", poll, VoteAnswer.Yes, VoteAnswer.Yes);
        await VoteAsync("Rider", poll, VoteAnswer.No, VoteAnswer.Yes);
        var beforeLast = await (await VoteAsync("Quent", poll, VoteAnswer.No, VoteAnswer.Maybe)).ReadAsync<PollDto>();

        Assert.Equal(PollStatus.Open, beforeLast.Status);
        Assert.Single(beforeLast.MissingMemberIds);

        var final = await (await VoteAsync("Kiki", poll, VoteAnswer.No, VoteAnswer.No)).ReadAsync<PollDto>();
        Assert.Equal(PollStatus.Locked, final.Status);
        Assert.Equal(poll.Slots[1].Id, final.LockedSlotId);
        Assert.Empty(final.MissingMemberIds);

        // Une fois calé, on ne vote plus.
        Assert.Equal(HttpStatusCode.Conflict, (await VoteAsync("Kiki", poll, VoteAnswer.Yes, VoteAnswer.Yes)).StatusCode);
    }

    [Fact]
    public async Task Sans_3_presents_le_sondage_reste_ouvert()
    {
        var poll = await CreateAsync("Quent", weeks: 2);
        foreach (var member in Everyone)
        {
            var answer = member is "Masquence" or "Kiki" ? VoteAnswer.Yes : VoteAnswer.No;
            await VoteAsync(member, poll, answer, VoteAnswer.No);
        }

        var result = await (await app.ClientsAsync())["Quent"].GetAsync<PollDto>($"/api/polls/{poll.Id}");
        Assert.Equal(PollStatus.Open, result.Status);
        Assert.Empty(result.MissingMemberIds);
    }

    [Fact]
    public async Task Le_createur_ou_l_admin_peut_caler_sans_attendre()
    {
        var clients = await app.ClientsAsync();
        var poll = await CreateAsync("Mammouth", weeks: 3);
        var lockA = new LockPoll(poll.Slots[0].Id);

        await VoteAsync("Mammouth", poll, VoteAnswer.Yes, VoteAnswer.No);
        await VoteAsync("Rider", poll, VoteAnswer.Yes, VoteAnswer.No);

        // 2 présents : pas assez.
        Assert.Equal(HttpStatusCode.BadRequest, (await clients["Mammouth"].PostAsync($"/api/polls/{poll.Id}/lock", lockA)).StatusCode);

        await VoteAsync("Quent", poll, VoteAnswer.Maybe, VoteAnswer.No);

        // Ni créateur ni admin : interdit.
        Assert.Equal(HttpStatusCode.Forbidden, (await clients["Rider"].PostAsync($"/api/polls/{poll.Id}/lock", lockA)).StatusCode);

        var locked = await (await clients["Mammouth"].PostAsync($"/api/polls/{poll.Id}/lock", lockA)).ReadAsync<PollDto>();
        Assert.Equal(PollStatus.Locked, locked.Status);
        Assert.Equal(poll.Slots[0].Id, locked.LockedSlotId);
        Assert.True(locked.CanManage);
        Assert.False((await clients["Rider"].GetAsync<PollDto>($"/api/polls/{poll.Id}")).CanManage);
        Assert.True((await clients["Masquence"].GetAsync<PollDto>($"/api/polls/{poll.Id}")).CanManage);
    }

    [Fact]
    public async Task Un_sondage_annule_disparait_de_la_liste()
    {
        var clients = await app.ClientsAsync();
        var poll = await CreateAsync("Kiki", weeks: 4);
        Assert.Contains(await clients["Rider"].GetAsync<PollDto[]>("/api/polls"), p => p.Id == poll.Id);

        Assert.Equal(HttpStatusCode.Forbidden, (await clients["Rider"].DeleteAsync($"/api/polls/{poll.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await clients["Kiki"].DeleteAsync($"/api/polls/{poll.Id}")).StatusCode);

        Assert.DoesNotContain(await clients["Rider"].GetAsync<PollDto[]>("/api/polls"), p => p.Id == poll.Id);
    }

    [Fact]
    public async Task Le_sondage_rappelle_ma_dispo_sur_chaque_creneau()
    {
        var clients = await app.ClientsAsync();
        var friday = FapApp.FutureFriday(5);
        var dispos = new AvailabilityUpdate(
        [
            new AvailabilityItem(friday, DayPart.Evening, Availability.Free),
            new AvailabilityItem(friday.AddDays(1), DayPart.Evening, Availability.Busy),
        ]);
        (await clients["Kiki"].PutAsync("/api/availability", dispos)).EnsureSuccessStatusCode();
        var poll = await CreateAsync("Rider", weeks: 5);

        var forKiki = await clients["Kiki"].GetAsync<PollDto>($"/api/polls/{poll.Id}");
        Assert.Equal([Availability.Free, Availability.Busy], forKiki.Slots.Select(s => s.MyAvailability));

        var forRider = await clients["Rider"].GetAsync<PollDto>($"/api/polls/{poll.Id}");
        Assert.All(forRider.Slots, s => Assert.Equal(Availability.Unknown, s.MyAvailability));
    }
}
