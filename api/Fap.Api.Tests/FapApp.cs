using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Fap.Api.Auth;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Fap.Api.Tests;

/// <summary>L'API démarrée sur une base SQLite temporaire, propre à chaque classe de tests.</summary>
public sealed class FapApp : WebApplicationFactory<Program>
{
    public const string AdminKey = "cle-admin-de-test";
    public const string LinkPrefix = "https://fap.test/#k=";

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"fap-test-{Guid.NewGuid():N}.db");
    private Dictionary<string, HttpClient>? _clients;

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

    /// <summary>Un client authentifié par membre, indexé par prénom.</summary>
    public async Task<Dictionary<string, HttpClient>> ClientsAsync()
    {
        if (_clients is null)
        {
            var links = await ClientFor(AdminKey).GetFromJsonAsync<MemberLinkDto[]>("/api/admin/links");
            _clients = links!.ToDictionary(l => l.Name, l => ClientFor(l.Link[LinkPrefix.Length..]));
        }

        return _clients;
    }

    /// <summary>Un vendredi dans le futur, décalé de <paramref name="weeks"/> semaines.</summary>
    public static DateOnly FutureFriday(int weeks = 0)
    {
        var date = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(60 + 7 * weeks);
        while (date.DayOfWeek != DayOfWeek.Friday) date = date.AddDays(1);
        return date;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        File.Delete(_dbPath);
    }
}

public static class HttpJson
{
    public static async Task<T> ReadAsync<T>(this HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<T>(FapApp.Json))!;
    }

    public static async Task<T> GetAsync<T>(this HttpClient client, string url) =>
        await (await client.GetAsync(url)).ReadAsync<T>();

    public static Task<HttpResponseMessage> PutAsync(this HttpClient client, string url, object body) =>
        client.PutAsJsonAsync(url, body, FapApp.Json);

    public static Task<HttpResponseMessage> PostAsync(this HttpClient client, string url, object body) =>
        client.PostAsJsonAsync(url, body, FapApp.Json);
}
