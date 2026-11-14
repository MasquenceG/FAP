using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Fap.Api.Auth;
using Fap.Api.Data;
using Fap.Api.Features;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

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

    /// <summary>Les notifications que l'API a voulu envoyer.</summary>
    public FakePushSender Pushes { get; } = new();

    /// <summary>L'horloge de l'API, qu'un test peut avancer.</summary>
    public TestTime Time { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Fap", $"Data Source={_dbPath};Pooling=False");
        builder.UseSetting("App:AdminKey", AdminKey);
        builder.UseSetting("App:PublicUrl", "https://fap.test/");
        builder.UseSetting("App:ExtraOrigins", "https://ancien.fap.test/");
        builder.UseSetting("Reminders:Enabled", "false");
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IPushSender>();
            services.AddSingleton<IPushSender>(Pushes);
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Time);
        });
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

public sealed class TestTime : TimeProvider
{
    public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;

    public override DateTimeOffset GetUtcNow() => Now;
}

public sealed class FakePushSender : IPushSender
{
    public List<(int MemberId, PushMessage Message)> Sent { get; } = [];

    /// <summary>Adresses d'abonnement que le navigateur est censé avoir révoquées.</summary>
    public HashSet<string> Gone { get; } = [];

    public Task<PushResult> SendAsync(PushSubscription subscription, PushMessage message)
    {
        if (Gone.Contains(subscription.Endpoint)) return Task.FromResult(PushResult.Gone);
        Sent.Add((subscription.MemberId, message));
        return Task.FromResult(PushResult.Sent);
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
