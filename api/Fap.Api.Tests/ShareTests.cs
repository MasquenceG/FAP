using System.Net;
using Fap.Api.Data;
using Fap.Api.Features;

namespace Fap.Api.Tests;

public class ShareTests(FapApp app) : IClassFixture<FapApp>
{
    [Fact]
    public async Task La_page_de_partage_est_publique_et_decrit_le_sondage()
    {
        var clients = await app.ClientsAsync();
        var slots = new List<SlotRef> { new(FapApp.FutureFriday(), DayPart.Evening) };
        var poll = await (await clients["Rider"].PostAsync("/api/polls", new CreatePoll("Soirée <b>chez Kiki</b>", slots))).ReadAsync<PollDto>();

        var share = new Uri(poll.ShareUrl);
        Assert.StartsWith("/s/", share.AbsolutePath);
        Assert.True(share.AbsolutePath.Length > 12);

        // Sans clé : c'est le robot de Messenger qui lit cette page.
        var html = await app.CreateClient().GetStringAsync(share.AbsolutePath);
        Assert.Contains("""<meta property="og:title" content="Soirée &lt;b&gt;chez Kiki&lt;/b&gt; : on vote">""", html);
        Assert.Contains("0/5 ont voté.", html);
        Assert.Contains($"url=https://fap.test/sondages/{poll.Id}", html);
        Assert.DoesNotContain("<b>chez", html);

        var votes = new VotesUpdate([new VoteItem(poll.Slots[0].Id, VoteAnswer.Yes)]);
        (await clients["Rider"].PutAsync($"/api/polls/{poll.Id}/votes", votes)).EnsureSuccessStatusCode();
        html = await app.CreateClient().GetStringAsync(share.AbsolutePath);
        Assert.Contains("1/5 ont voté. En tête : ", html);
        Assert.Contains("(1 présent)", html);
    }

    [Fact]
    public async Task Un_lien_de_partage_inconnu_ne_revele_rien()
    {
        var response = await app.CreateClient().GetAsync("/s/pas-un-vrai-jeton");
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
