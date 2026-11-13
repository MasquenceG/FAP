namespace Fap.Api;

/// <summary>Le groupe vit à l'heure de Paris : « aujourd'hui » ne dépend pas du fuseau du serveur.</summary>
public class Clock(TimeProvider time)
{
    private static readonly TimeZoneInfo Paris = TimeZoneInfo.FindSystemTimeZoneById("Europe/Paris");

    public DateTime ParisNow => TimeZoneInfo.ConvertTime(time.GetUtcNow(), Paris).DateTime;

    public DateOnly Today => DateOnly.FromDateTime(ParisNow);

    /// <summary>Le jour, à Paris, d'un instant enregistré en UTC.</summary>
    public static DateOnly ParisDate(DateTime utc) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), Paris));

    public DateTime UtcNow => time.GetUtcNow().UtcDateTime;
}
