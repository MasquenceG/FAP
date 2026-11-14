using System.Text.Json;
using System.Text.Json.Serialization;
using Fap.Api;
using Fap.Api.Auth;
using Fap.Api.Data;
using Fap.Api.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<Clock>();
builder.Services.ConfigureHttpJsonOptions(json =>
    json.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

builder.Services.AddDbContext<FapDb>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("Fap") ?? "Data Source=fap.db"));

// URL publique du front : sert à construire les liens personnels et à autoriser le front en CORS.
var publicUrl = (builder.Configuration["App:PublicUrl"] ?? "http://localhost:5173").TrimEnd('/');
// Autres adresses du même front (l'adresse Azure d'origine derrière le domaine perso), séparées par des virgules.
var extraOrigins = (builder.Configuration["App:ExtraOrigins"] ?? "")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .Select(origin => origin.TrimEnd('/'));
builder.Services.AddCors(cors => cors.AddDefaultPolicy(policy =>
    policy.WithOrigins([publicUrl, .. extraOrigins]).AllowAnyMethod().AllowAnyHeader()));

builder.Services.AddSingleton<VapidKeys>();
builder.Services.AddSingleton<IPushSender, WebPushSender>();
builder.Services.AddScoped<Notifier>();
builder.Services.AddScoped<Reminders>();
builder.Services.AddScoped<BirthdayReminders>();
if (builder.Configuration.GetValue("Reminders:Enabled", true))
{
    builder.Services.AddHostedService<ReminderWorker>();
}

// En production l'API est derrière le proxy de Container Apps : on lui fait confiance pour
// le schéma et l'hôte d'origine, qui servent à construire les liens de partage.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<FapDb>();
    await db.Database.MigrateAsync();
    await Seed.EnsureMembersAsync(db, app.Configuration["App:AdminKey"]);
    await app.Services.GetRequiredService<VapidKeys>().LoadAsync(db);
    await PollEndpoints.EnsureShareTokensAsync(db);

    if (app.Environment.IsDevelopment())
    {
        foreach (var member in await db.Members.OrderBy(m => m.Id).ToListAsync())
        {
            app.Logger.LogInformation("Lien de {Name} : {Link}", member.Name, PersonalLink(member));
        }
    }
}

app.UseForwardedHeaders();
app.UseCors();

app.MapShare(publicUrl);

var api = app.MapGroup("/api");

api.MapGet("/health", () => Results.Ok(new { status = "ok" }));

var members = api.MapGroup("").AddEndpointFilter<MemberFilter>();

members.MapGet("/me", (HttpContext http) => MemberDto.From(MemberFilter.Current(http)));

members.MapGet("/members", async (FapDb db) =>
    (await db.Members.AsNoTracking().OrderBy(m => m.Id).ToListAsync()).Select(MemberDto.From));

members.MapGet("/admin/links", async (FapDb db) =>
        (await db.Members.AsNoTracking().OrderBy(m => m.Id).ToListAsync())
        .Select(m => new MemberLinkDto(m.Name, m.Icon, PersonalLink(m))))
    .AddEndpointFilter<AdminFilter>();

members.MapAvailability();
members.MapPolls();
members.MapSoiree();
members.MapWeeks();
members.MapTrips();
members.MapRules();
members.MapBirthdays();
members.MapGifts();
members.MapPush();

app.Run();

// La clé voyage dans le fragment de l'URL : il n'est jamais envoyé au serveur, donc absent des journaux.
string PersonalLink(Member member) => $"{publicUrl}/#k={member.AccessKey}";

public record MemberDto(int Id, string Name, string Icon, bool IsAdmin)
{
    public static MemberDto From(Member member) => new(member.Id, member.Name, member.Icon, member.IsAdmin);
}

public record MemberLinkDto(string Name, string Icon, string Link);

public partial class Program;
