using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Data;

public static class Seed
{
    /// <summary>Les 5 membres du groupe. La liste est fixe : pas d'inscription.</summary>
    private static readonly (string Name, string Icon, bool IsAdmin)[] Roster =
    [
        ("Masquence", "pc", true),
        ("Mammouth", "mammoth", false),
        ("Rider", "helmet", false),
        ("Quent", "joint", false),
        ("Kiki", "parachute", false),
    ];

    /// <summary>
    /// Crée les membres manquants avec une clé aléatoire. Si <paramref name="adminKey"/> est fourni,
    /// il devient la clé de l'admin : c'est ce qui lui permet d'entrer la première fois
    /// et de récupérer les liens des autres.
    /// </summary>
    public static async Task EnsureMembersAsync(FapDb db, string? adminKey)
    {
        var existing = await db.Members.ToDictionaryAsync(m => m.Name);

        foreach (var (name, icon, isAdmin) in Roster)
        {
            if (!existing.TryGetValue(name, out var member))
            {
                member = new Member { Name = name, Icon = icon, IsAdmin = isAdmin, AccessKey = NewKey() };
                db.Members.Add(member);
            }
            else
            {
                // L'icône est fixe : un changement de la liste ci-dessus se propage à la base existante.
                member.Icon = icon;
            }

            if (isAdmin && !string.IsNullOrWhiteSpace(adminKey))
            {
                member.AccessKey = adminKey;
            }
        }

        await db.SaveChangesAsync();
    }

    private static string NewKey() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
}
