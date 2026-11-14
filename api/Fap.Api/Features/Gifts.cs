using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

public static class GiftRules
{
    /// <summary>L'acheteur participe comme les autres : le prix est divisé entre le fêté exclu et les 4 payeurs, arrondi à l'euro supérieur.</summary>
    public const int Payers = 4;

    public static int Share(int amount) => (amount + Payers - 1) / Payers;
}

public record ShareDto(int MemberId, bool Paid);

public record GiftDto(int Id, int ForMemberId, string Title, int BuyerId, int Amount, int Share, DateTime CreatedAtUtc, bool Closed, IReadOnlyList<ShareDto> Shares);

public record NewGift(int? ForMemberId, string? Title, int? Amount);

public record ShareUpdate(bool? Paid);

/// <summary>
/// Cagnotte cadeau : l'outil note qui a payé sa part, rien de plus. Le fêté ne doit jamais rien voir :
/// ni dans la liste, ni par une route (404, comme si elle n'existait pas), ni par une notification.
/// </summary>
public static class GiftEndpoints
{
    private const int MaxAmount = 5000;
    private const int MaxTitle = 80;

    public static void MapGifts(this RouteGroupBuilder api)
    {
        api.MapGet("/gifts", List);
        api.MapPost("/gifts", Create);
        api.MapPut("/gifts/{id:int}/shares/{memberId:int}", SetShare);
        api.MapPost("/gifts/{id:int}/close", Close);
        api.MapDelete("/gifts/{id:int}", Delete);
    }

    private static GiftDto ToDto(GiftPot pot) => new(
        pot.Id, pot.ForMemberId, pot.Title, pot.BuyerId, pot.Amount, GiftRules.Share(pot.Amount), pot.CreatedAtUtc, pot.Closed,
        pot.Shares.OrderBy(s => s.MemberId).Select(s => new ShareDto(s.MemberId, s.Paid)).ToList());

    /// <summary>La cagnotte, sauf si elle n'existe pas ou si je suis le fêté : même 404 dans les deux cas.</summary>
    private static Task<GiftPot?> FindVisible(FapDb db, int id, int me) =>
        db.GiftPots.Include(p => p.Shares).FirstOrDefaultAsync(p => p.Id == id && p.ForMemberId != me);

    private static async Task<IEnumerable<GiftDto>> List(HttpContext http, FapDb db)
    {
        var me = MemberFilter.Current(http).Id;
        var pots = await db.GiftPots.AsNoTracking().Include(p => p.Shares)
            .Where(p => p.ForMemberId != me)
            .OrderByDescending(p => p.Id)
            .ToListAsync();
        return pots.Select(ToDto);
    }

    private static async Task<IResult> Create(NewGift body, HttpContext http, FapDb db, Notifier notifier)
    {
        var me = MemberFilter.Current(http);
        var title = body.Title?.Trim();
        if (title is not { Length: > 0 and <= MaxTitle })
        {
            return Results.BadRequest(new { error = $"Il faut un titre de {MaxTitle} caractères au plus." });
        }

        if (body.Amount is not (>= 1 and <= MaxAmount))
        {
            return Results.BadRequest(new { error = $"Le montant va de 1 à {MaxAmount} euros." });
        }

        if (body.ForMemberId is not { } forId || !await db.Members.AnyAsync(m => m.Id == forId))
        {
            return Results.BadRequest(new { error = "Ce membre n'existe pas." });
        }

        if (forId == me.Id)
        {
            return Results.BadRequest(new { error = "Tu ne peux pas ouvrir une cagnotte pour toi-même." });
        }

        var debtors = await db.Members.Where(m => m.Id != forId && m.Id != me.Id).OrderBy(m => m.Id).ToListAsync();
        var pot = new GiftPot
        {
            ForMemberId = forId,
            Title = title,
            BuyerId = me.Id,
            Amount = body.Amount.Value,
            CreatedAtUtc = DateTime.UtcNow,
            Shares = debtors.Select(m => new GiftShare { MemberId = m.Id }).ToList(),
        };
        db.GiftPots.Add(pot);
        await db.SaveChangesAsync();

        var forName = await db.Members.Where(m => m.Id == forId).Select(m => m.Name).FirstAsync();
        await notifier.NotifyAsync(debtors.Select(m => m.Id), new PushMessage(
            "Cagnotte cadeau",
            $"{me.Name} a acheté « {title} » pour {forName} : ta part est de {GiftRules.Share(pot.Amount)} €.",
            "/groupe/cagnottes"));

        return Results.Ok(ToDto(pot));
    }

    private static async Task<IResult> SetShare(int id, int memberId, ShareUpdate body, HttpContext http, FapDb db)
    {
        var me = MemberFilter.Current(http).Id;
        var pot = await FindVisible(db, id, me);
        if (pot is null) return Results.NotFound();

        var share = pot.Shares.FirstOrDefault(s => s.MemberId == memberId);
        if (share is null) return Results.NotFound();
        if (body.Paid is not { } paid) return Results.BadRequest(new { error = "Il faut dire si la part est payée." });

        // L'acheteur coche qui l'a remboursé ; chacun peut cocher sa propre part.
        if (pot.BuyerId != me && memberId != me) return Results.StatusCode(StatusCodes.Status403Forbidden);
        if (pot.Closed) return Results.Conflict(new { error = "Cette cagnotte est close." });

        share.Paid = paid;
        await db.SaveChangesAsync();
        return Results.Ok(ToDto(pot));
    }

    private static async Task<IResult> Close(int id, HttpContext http, FapDb db)
    {
        var me = MemberFilter.Current(http);
        var pot = await FindVisible(db, id, me.Id);
        if (pot is null) return Results.NotFound();
        if (pot.BuyerId != me.Id && !me.IsAdmin) return Results.StatusCode(StatusCodes.Status403Forbidden);

        pot.Closed = true;
        await db.SaveChangesAsync();
        return Results.Ok(ToDto(pot));
    }

    private static async Task<IResult> Delete(int id, HttpContext http, FapDb db)
    {
        var me = MemberFilter.Current(http);
        var pot = await FindVisible(db, id, me.Id);
        if (pot is null) return Results.NotFound();
        if (pot.BuyerId != me.Id && !me.IsAdmin) return Results.StatusCode(StatusCodes.Status403Forbidden);

        db.GiftShares.RemoveRange(pot.Shares);
        db.GiftPots.Remove(pot);
        await db.SaveChangesAsync();
        return Results.NoContent();
    }
}
