namespace Fap.Api;

/// <summary>Le groupe vit à l'heure de Paris : « aujourd'hui » ne dépend pas du fuseau du serveur.</summary>
public class Clock(TimeProvider time)
{
    private static readonly TimeZoneInfo Paris = TimeZoneInfo.FindSystemTimeZoneById("Europe/Paris");

    public DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), Paris).DateTime);

    public DateTime UtcNow => time.GetUtcNow().UtcDateTime;
}
