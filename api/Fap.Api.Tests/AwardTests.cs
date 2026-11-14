using System.Net;
using Fap.Api.Features;

namespace Fap.Api.Tests;

public class AwardTests(FapApp app) : IClassFixture<FapApp>
{
    private async Task<HttpClient> As(string name) => (await app.ClientsAsync())[name];

    private async Task<AwardCategoryDto> AddAsync(string who, string title)
    {
        var awards = await (await (await As(who)).PostAsync("/api/awards/categories", new NewCategory(title))).ReadAsync<AwardsDto>();
        return awards.Categories.Single(c => c.Title == title);
    }

    private async Task VoteAsync(string who, int categoryId, string? nominee)
    {
        int? nomineeId = nominee is null ? null : await Soirees.IdOfAsync(app, nominee);
        (await (await As(who)).PutAsync($"/api/awards/categories/{categoryId}/vote", new { nomineeId })).EnsureSuccessStatusCode();
    }

    private static int Year => DateTime.UtcNow.Year;

    [Fact]
    public async Task Avant_la_cloture_chacun_ne_voit_que_son_vote_et_le_nombre_de_votants()
    {
        var category = await AddAsync("Rider", "Le plus en retard");
        await VoteAsync("Rider", category.Id, "Kiki");
        await VoteAsync("Quent", category.Id, "Kiki");
        await VoteAsync("Mammouth", category.Id, "Rider");

        var seen = (await (await As("Quent")).GetAsync<AwardsDto>($"/api/awards?year={Year}")).Categories.Single(c => c.Id == category.Id);
        Assert.Equal(await Soirees.IdOfAsync(app, "Kiki"), seen.MyVote);
        Assert.Equal(3, seen.VoterCount);
        Assert.Null(seen.Result);

        // Quelqu'un qui n'a pas voté ne voit aucun vote, pas même le sien.
        var silent = (await (await As("Masquence")).GetAsync<AwardsDto>($"/api/awards?year={Year}")).Categories.Single(c => c.Id == category.Id);
        Assert.Null(silent.MyVote);
        Assert.Null(silent.Result);

        // On change d'avis, puis on retire son vote.
        await VoteAsync("Quent", category.Id, "Quent");
        await VoteAsync("Quent", category.Id, null);
        var after = (await (await As("Quent")).GetAsync<AwardsDto>($"/api/awards?year={Year}")).Categories.Single(c => c.Id == category.Id);
        Assert.Null(after.MyVote);
        Assert.Equal(2, after.VoterCount);
    }

    [Fact]
    public async Task Seul_l_admin_close_et_seuls_l_auteur_ou_l_admin_suppriment_une_categorie()
    {
        var category = await AddAsync("Rider", "Le plus mystérieux");
        var other = await As("Kiki");
        Assert.Equal(HttpStatusCode.Forbidden, (await other.PostAsync("/api/awards/close", new { year = Year })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.DeleteAsync($"/api/awards/categories/{category.Id}")).StatusCode);

        await VoteAsync("Quent", category.Id, "Rider");
        var byAuthor = await (await (await As("Rider")).DeleteAsync($"/api/awards/categories/{category.Id}")).ReadAsync<AwardsDto>();
        Assert.DoesNotContain(byAuthor.Categories, c => c.Id == category.Id);

        var another = await AddAsync("Rider", "Le plus bruyant");
        var byAdmin = await (await (await As("Masquence")).DeleteAsync($"/api/awards/categories/{another.Id}")).ReadAsync<AwardsDto>();
        Assert.DoesNotContain(byAdmin.Categories, c => c.Id == another.Id);
    }

    [Fact]
    public async Task Un_vote_pour_un_inconnu_ou_une_categorie_inconnue_est_refuse()
    {
        var category = await AddAsync("Mammouth", "Le plus ponctuel");
        var mammouth = await As("Mammouth");
        Assert.Equal(HttpStatusCode.BadRequest, (await mammouth.PutAsync($"/api/awards/categories/{category.Id}/vote", new { nomineeId = 99999 })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await mammouth.PutAsync("/api/awards/categories/99999/vote", new { nomineeId = 1 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await mammouth.PostAsync("/api/awards/categories", new NewCategory(" "))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await mammouth.PostAsync("/api/awards/categories", new NewCategory(new string('x', 81)))).StatusCode);
    }

    [Fact]
    public async Task Les_annees_ont_leur_propre_palmares()
    {
        await AddAsync("Rider", "Catégorie de cette année");
        var years = await (await As("Rider")).GetAsync<int[]>("/api/awards/years");
        Assert.Contains(Year, years);
        Assert.Empty((await (await As("Rider")).GetAsync<AwardsDto>($"/api/awards?year={Year - 1}")).Categories);
    }
}

/// <summary>À part : clore l'année ferme tout pour les autres tests de la classe.</summary>
public class AwardCloseTests(FapApp app) : IClassFixture<FapApp>
{
    private async Task<HttpClient> As(string name) => (await app.ClientsAsync())[name];

    private static int Year => DateTime.UtcNow.Year;

    private async Task<AwardCategoryDto> AddAsync(string who, string title)
    {
        var awards = await (await (await As(who)).PostAsync("/api/awards/categories", new NewCategory(title))).ReadAsync<AwardsDto>();
        return awards.Categories.Single(c => c.Title == title);
    }

    private async Task VoteAsync(string who, int categoryId, string nominee)
    {
        var nomineeId = await Soirees.IdOfAsync(app, nominee);
        (await (await As(who)).PutAsync($"/api/awards/categories/{categoryId}/vote", new { nomineeId })).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Les_ex_aequo_gagnent_ensemble_et_le_decompte_apparait_une_fois_close()
    {
        var tie = await AddAsync("Kiki", "Le plus drôle");
        var clear = await AddAsync("Kiki", "Le meilleur cuisinier");
        var empty = await AddAsync("Kiki", "Le plus discret");
        await VoteAsync("Masquence", tie.Id, "Rider");
        await VoteAsync("Mammouth", tie.Id, "Rider");
        await VoteAsync("Quent", tie.Id, "Kiki");
        await VoteAsync("Kiki", tie.Id, "Kiki");
        await VoteAsync("Masquence", clear.Id, "Mammouth");

        var close = await (await As("Masquence")).PostAsync("/api/awards/close", new { year = Year });
        var closed = await close.ReadAsync<AwardsDto>();
        Assert.True(closed.Closed);

        var riderId = await Soirees.IdOfAsync(app, "Rider");
        var kikiId = await Soirees.IdOfAsync(app, "Kiki");
        var tieResult = closed.Categories.Single(c => c.Id == tie.Id).Result!;
        Assert.Equal([riderId, kikiId], tieResult.WinnerIds.Order());
        Assert.All(tieResult.Tally, t => Assert.Equal(2, t.Votes));
        Assert.Equal([await Soirees.IdOfAsync(app, "Mammouth")], closed.Categories.Single(c => c.Id == clear.Id).Result!.WinnerIds);
        Assert.Empty(closed.Categories.Single(c => c.Id == empty.Id).Result!.WinnerIds);

        // Tout le monde voit alors les résultats.
        var seen = await (await As("Quent")).GetAsync<AwardsDto>($"/api/awards?year={Year}");
        Assert.True(seen.Closed);
        Assert.NotNull(seen.Categories.Single(c => c.Id == tie.Id).Result);

        // Après la clôture, tout est refusé avec 409 et on ne rouvre pas.
        var quent = await As("Quent");
        Assert.Equal(HttpStatusCode.Conflict, (await quent.PutAsync($"/api/awards/categories/{tie.Id}/vote", new { nomineeId = kikiId })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await quent.PostAsync("/api/awards/categories", new NewCategory("Trop tard"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await (await As("Kiki")).DeleteAsync($"/api/awards/categories/{tie.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await (await As("Masquence")).PostAsync("/api/awards/close", new { year = Year })).StatusCode);
    }
}

public class AwardLimitTests(FapApp app) : IClassFixture<FapApp>
{
    [Fact]
    public async Task Vingt_categories_par_an_au_plus()
    {
        var rider = (await app.ClientsAsync())["Rider"];
        for (var i = 0; i < 20; i++)
        {
            (await rider.PostAsync("/api/awards/categories", new NewCategory($"Catégorie {i}"))).EnsureSuccessStatusCode();
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await rider.PostAsync("/api/awards/categories", new NewCategory("La vingt et unième"))).StatusCode);
    }
}
