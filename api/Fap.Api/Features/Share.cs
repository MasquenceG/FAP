using System.Text.Encodings.Web;
using System.Text.Unicode;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

/// <summary>Libellés français écrits à la main : pas de dépendance aux données de culture du serveur.</summary>
public static class Fr
{
    private static readonly string[] Days = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

    private static readonly string[] Months =
    [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre",
    ];

    /// <summary>« vendredi 20 novembre · soir »</summary>
    public static string Slot(DateOnly date, DayPart part) =>
        $"{Days[(int)date.DayOfWeek]} {date.Day} {Months[date.Month - 1]} · {(part == DayPart.Day ? "journée" : "soir")}";

    /// <summary>« 10 – 17 juillet », ou « 28 juin – 5 juillet » à cheval sur deux mois : une semaine de vacances, du samedi au samedi.</summary>
    public static string Week(DateOnly start)
    {
        var end = start.AddDays(7);
        return start.Month == end.Month
            ? $"{start.Day} – {end.Day} {Months[end.Month - 1]}"
            : $"{start.Day} {Months[start.Month - 1]} – {end.Day} {Months[end.Month - 1]}";
    }

    public static string Present(int count) => count > 1 ? $"{count} présents" : $"{count} présent";

    public static string Capitalize(string text) => char.ToUpperInvariant(text[0]) + text[1..];
}

/// <summary>
/// Page de partage d'un sondage. Elle est publique, car c'est elle que Messenger lit pour fabriquer
/// l'aperçu du lien ; un humain qui l'ouvre est renvoyé vers l'appli.
/// </summary>
public static class ShareEndpoints
{
    // Échappe ce qui est dangereux en HTML mais laisse les accents lisibles.
    private static readonly HtmlEncoder Html = HtmlEncoder.Create(UnicodeRanges.All);

    public static void MapShare(this WebApplication app, string publicUrl)
    {
        app.MapGet("/s/{token}", async (string token, FapDb db) =>
        {
            var poll = token.Length == 0
                ? null
                : await db.Polls.AsNoTracking()
                    .Include(p => p.Slots).ThenInclude(s => s.Votes)
                    .FirstOrDefaultAsync(p => p.ShareToken == token);
            if (poll is null) return Results.NotFound();

            var memberCount = await db.Members.CountAsync();
            var (title, description) = Describe(poll, memberCount);
            return Results.Content(Page(title, description, $"{publicUrl}/sondages/{poll.Id}", $"{publicUrl}/pwa-512x512.png"), "text/html; charset=utf-8");
        });
    }

    public static (string Title, string Description) Describe(Poll poll, int memberCount)
    {
        if (poll.Status == PollStatus.Cancelled)
        {
            return ($"{poll.Title} : sondage annulé", "Ce sondage n'est plus d'actualité.");
        }

        if (poll.Status == PollStatus.Locked)
        {
            var locked = poll.Slots.Single(s => s.Id == poll.LockedSlotId);
            return ($"{poll.Title} : c'est calé", $"{Fr.Capitalize(Fr.Slot(locked.Date, locked.Part))}. {Fr.Present(PollRules.Attendees(locked))}.");
        }

        var voters = poll.Slots.SelectMany(s => s.Votes).Select(v => v.MemberId).Distinct().Count();
        var best = PollRules.Best(poll);
        var lead = PollRules.Attendees(best) > 0
            ? $" En tête : {Fr.Slot(best.Date, best.Part)} ({Fr.Present(PollRules.Attendees(best))})."
            : "";
        return ($"{poll.Title} : on vote", $"{voters}/{memberCount} ont voté.{lead} Réponds en un tap.");
    }

    private static string Page(string title, string description, string target, string image)
    {
        string E(string value) => Html.Encode(value);
        return $"""
            <!doctype html>
            <html lang="fr">
            <head>
            <meta charset="utf-8">
            <title>{E(title)}</title>
            <meta property="og:type" content="website">
            <meta property="og:site_name" content="FAP">
            <meta property="og:title" content="{E(title)}">
            <meta property="og:description" content="{E(description)}">
            <meta property="og:image" content="{E(image)}">
            <meta http-equiv="refresh" content="0;url={E(target)}">
            </head>
            <body><a href="{E(target)}">{E(title)}</a></body>
            </html>
            """;
    }
}
