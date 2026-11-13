using System.Net;
using System.Net.Http.Json;

namespace Fap.Api.Tests;

public class ApiTests(FapApp app) : IClassFixture<FapApp>
{
    [Fact]
    public async Task Health_repond_sans_cle()
    {
        var response = await app.CreateClient().GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("cle-inconnue")]
    public async Task Sans_cle_valide_c_est_401(string? key)
    {
        var client = key is null ? app.CreateClient() : app.ClientFor(key);
        var response = await client.GetAsync("/api/me");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task La_cle_admin_identifie_Masquence()
    {
        var me = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<MemberDto>("/api/me");
        Assert.Equal(new MemberDto(me!.Id, "Masquence", "pc", true), me);
    }

    [Fact]
    public async Task Les_5_membres_sont_seedes_avec_leur_icone()
    {
        var members = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<MemberDto[]>("/api/members");
        Assert.Equal(
            [("Masquence", "pc"), ("Mammouth", "mammoth"), ("Rider", "helmet"), ("Quent", "grapes"), ("Kiki", "parachute")],
            members!.Select(m => (m.Name, m.Icon)));
        Assert.Single(members!, m => m.IsAdmin);
    }

    [Fact]
    public async Task Chaque_lien_personnel_identifie_son_membre()
    {
        var links = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<MemberLinkDto[]>("/api/admin/links");
        Assert.Equal(5, links!.Length);
        Assert.Equal(5, links.Select(l => l.Link).Distinct().Count());

        foreach (var link in links)
        {
            Assert.StartsWith(FapApp.LinkPrefix, link.Link);
            var me = await app.ClientFor(link.Link[FapApp.LinkPrefix.Length..]).GetFromJsonAsync<MemberDto>("/api/me");
            Assert.Equal(link.Name, me!.Name);
        }
    }

    [Fact]
    public async Task Un_membre_non_admin_ne_voit_pas_les_liens()
    {
        var clients = await app.ClientsAsync();
        var response = await clients["Rider"].GetAsync("/api/admin/links");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
