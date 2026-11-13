using System.Net;
using System.Text.Json;
using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;
using WebPush;
using PushSubscription = Fap.Api.Data.PushSubscription;

namespace Fap.Api.Features;

/// <summary>Contenu d'une notification. <c>Url</c> est le chemin ouvert dans l'appli au clic.</summary>
public record PushMessage(string Title, string Body, string Url);

public enum PushResult
{
    Sent,

    /// <summary>L'abonnement n'existe plus côté navigateur : à supprimer.</summary>
    Gone,
    Failed,
}

public interface IPushSender
{
    Task<PushResult> SendAsync(PushSubscription subscription, PushMessage message);
}

/// <summary>
/// Clés VAPID du serveur. Elles sont générées au premier démarrage et gardées en base :
/// rien à configurer, et elles restent stables tant que la base vit.
/// </summary>
public class VapidKeys
{
    private const string PublicSetting = "vapid.public";
    private const string PrivateSetting = "vapid.private";

    public string PublicKey { get; private set; } = "";
    public string PrivateKey { get; private set; } = "";

    public async Task LoadAsync(FapDb db)
    {
        var settings = await db.AppSettings
            .Where(s => s.Key == PublicSetting || s.Key == PrivateSetting)
            .ToDictionaryAsync(s => s.Key, s => s.Value);

        if (!settings.ContainsKey(PublicSetting) || !settings.ContainsKey(PrivateSetting))
        {
            var generated = VapidHelper.GenerateVapidKeys();
            settings[PublicSetting] = generated.PublicKey;
            settings[PrivateSetting] = generated.PrivateKey;
            db.AppSettings.RemoveRange(await db.AppSettings.Where(s => s.Key == PublicSetting || s.Key == PrivateSetting).ToListAsync());
            db.AppSettings.Add(new AppSetting { Key = PublicSetting, Value = generated.PublicKey });
            db.AppSettings.Add(new AppSetting { Key = PrivateSetting, Value = generated.PrivateKey });
            await db.SaveChangesAsync();
        }

        PublicKey = settings[PublicSetting];
        PrivateKey = settings[PrivateSetting];
    }
}

public class WebPushSender(VapidKeys keys, IConfiguration configuration, ILogger<WebPushSender> logger) : IPushSender
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly WebPushClient _client = new();

    // Les services de push exigent un contact : une adresse mailto: ou une URL https.
    private readonly string _subject = configuration["Push:Subject"] ?? "mailto:fap@example.com";

    public async Task<PushResult> SendAsync(PushSubscription subscription, PushMessage message)
    {
        try
        {
            await _client.SendNotificationAsync(
                new WebPush.PushSubscription(subscription.Endpoint, subscription.P256dh, subscription.Auth),
                JsonSerializer.Serialize(message, Json),
                new VapidDetails(_subject, keys.PublicKey, keys.PrivateKey));
            return PushResult.Sent;
        }
        catch (WebPushException error) when (error.StatusCode is HttpStatusCode.Gone or HttpStatusCode.NotFound)
        {
            return PushResult.Gone;
        }
        catch (Exception error)
        {
            logger.LogWarning(error, "Notification non envoyée au membre {MemberId}", subscription.MemberId);
            return PushResult.Failed;
        }
    }
}

/// <summary>Envoie une notification à tous les appareils d'un ensemble de membres.</summary>
public class Notifier(FapDb db, IPushSender sender)
{
    public async Task NotifyAsync(IEnumerable<int> memberIds, PushMessage message)
    {
        var ids = memberIds.ToList();
        var subscriptions = await db.PushSubscriptions.Where(s => ids.Contains(s.MemberId)).ToListAsync();

        foreach (var subscription in subscriptions)
        {
            if (await sender.SendAsync(subscription, message) == PushResult.Gone)
            {
                db.PushSubscriptions.Remove(subscription);
            }
        }

        await db.SaveChangesAsync();
    }
}

public record PushKeyDto(string PublicKey);

public record SubscriptionKeys(string? P256dh, string? Auth);

public record SubscribeRequest(string? Endpoint, SubscriptionKeys? Keys);

public record UnsubscribeRequest(string? Endpoint);

public static class PushEndpoints
{
    public static void MapPush(this RouteGroupBuilder api)
    {
        api.MapGet("/push/key", (VapidKeys keys) => new PushKeyDto(keys.PublicKey));
        api.MapPost("/push/subscriptions", Subscribe);
        api.MapPost("/push/unsubscribe", Unsubscribe);
    }

    private static async Task<IResult> Subscribe(SubscribeRequest body, HttpContext http, FapDb db)
    {
        // Le serveur enverra des requêtes à cette adresse : on n'accepte que du https.
        if (!Uri.TryCreate(body.Endpoint, UriKind.Absolute, out var endpoint) || endpoint.Scheme != Uri.UriSchemeHttps
            || body.Endpoint!.Length > 1000
            || body.Keys is not { P256dh.Length: > 0 and <= 200, Auth.Length: > 0 and <= 200 })
        {
            return Results.BadRequest(new { error = "Abonnement invalide." });
        }

        var me = MemberFilter.Current(http).Id;
        var subscription = await db.PushSubscriptions.FirstOrDefaultAsync(s => s.Endpoint == body.Endpoint);
        if (subscription is null)
        {
            db.PushSubscriptions.Add(new PushSubscription
            {
                MemberId = me, Endpoint = body.Endpoint, P256dh = body.Keys.P256dh, Auth = body.Keys.Auth,
            });
        }
        else
        {
            // Même appareil, rouvert avec un autre lien perso : il change de propriétaire.
            subscription.MemberId = me;
            subscription.P256dh = body.Keys.P256dh;
            subscription.Auth = body.Keys.Auth;
        }

        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    private static async Task<IResult> Unsubscribe(UnsubscribeRequest body, HttpContext http, FapDb db)
    {
        var me = MemberFilter.Current(http).Id;
        await db.PushSubscriptions.Where(s => s.MemberId == me && s.Endpoint == body.Endpoint).ExecuteDeleteAsync();
        return Results.NoContent();
    }
}
