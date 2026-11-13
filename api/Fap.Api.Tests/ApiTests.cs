using System.Net;
using System.Net.Http.Json;
using Fap.Api.Auth;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Fap.Api.Tests;

public sealed class FapApp : WebApplicationFactory<Program>
{
    public const string AdminKey = "cle-admin-de-test";
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"fap-test-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Fap", $"Data Source={_dbPath};Pooling=False");
        builder.UseSetting("App:AdminKey", AdminKey);
        builder.UseSetting("App:PublicUrl", "https://fap.test/");
    }

    public HttpClient ClientFor(string key)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(MemberFilter.HeaderName, key);
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        File.Delete(_dbPath);
    }
}

public class ApiTests(FapApp app) : IClassFixture<FapApp>
{
    private record Member(int Id, string Name, string Icon, bool IsAdmin);
    private record MemberLink(string Name, string Icon, string Link);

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
        var me = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<Member>("/api/me");
        Assert.Equal(new Member(me!.Id, "Masquence", "pc", true), me);
    }

    [Fact]
    public async Task Les_5_membres_sont_seedes_avec_leur_icone()
    {
        var members = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<Member[]>("/api/members");
        Assert.Equal(
            [("Masquence", "pc"), ("Mammouth", "mammoth"), ("Rider", "helmet"), ("Quent", "grapes"), ("Kiki", "parachute")],
            members!.Select(m => (m.Name, m.Icon)));
        Assert.Single(members!, m => m.IsAdmin);
    }

    [Fact]
    public async Task Chaque_lien_personnel_identifie_son_membre()
    {
        var links = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<MemberLink[]>("/api/admin/links");
        Assert.Equal(5, links!.Length);
        Assert.Equal(5, links.Select(l => l.Link).Distinct().Count());

        foreach (var link in links)
        {
            const string prefix = "https://fap.test/#k=";
            Assert.StartsWith(prefix, link.Link);
            var me = await app.ClientFor(link.Link[prefix.Length..]).GetFromJsonAsync<Member>("/api/me");
            Assert.Equal(link.Name, me!.Name);
        }
    }

    [Fact]
    public async Task Un_membre_non_admin_ne_voit_pas_les_liens()
    {
        var links = await app.ClientFor(FapApp.AdminKey).GetFromJsonAsync<MemberLink[]>("/api/admin/links");
        var riderKey = links!.Single(l => l.Name == "Rider").Link.Split("#k=")[1];

        var response = await app.ClientFor(riderKey).GetAsync("/api/admin/links");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
