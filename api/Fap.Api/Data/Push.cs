namespace Fap.Api.Data;

/// <summary>Abonnement Web Push d'un appareil d'un membre.</summary>
public class PushSubscription
{
    public int Id { get; set; }
    public int MemberId { get; set; }
    public required string Endpoint { get; set; }
    public required string P256dh { get; set; }
    public required string Auth { get; set; }
}

/// <summary>Réglage technique conservé en base, comme les clés VAPID générées au premier démarrage.</summary>
public class AppSetting
{
    public required string Key { get; set; }
    public required string Value { get; set; }
}
