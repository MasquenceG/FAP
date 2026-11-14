using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

public record RuleDto(int Id, string Text, int Position);

public record RulesDto(IReadOnlyList<RuleDto> Rules);

public record RuleText(string? Text);

public record RuleOrder(List<int>? Ids);

/// <summary>Les commandements FAP : une liste lue par tous, que seul l'admin écrit, modifie, supprime et ordonne.</summary>
public static class RuleEndpoints
{
    private const int MaxText = 140;
    private const int MaxRules = 50;

    public static void MapRules(this RouteGroupBuilder api)
    {
        api.MapGet("/rules", List);
        api.MapPost("/rules", Add).AddEndpointFilter<AdminFilter>();
        api.MapPut("/rules/order", Reorder).AddEndpointFilter<AdminFilter>();
        api.MapPut("/rules/{id:int}", Edit).AddEndpointFilter<AdminFilter>();
        api.MapDelete("/rules/{id:int}", DeleteRule).AddEndpointFilter<AdminFilter>();
    }

    private static string? ValidText(RuleText body) => body.Text?.Trim() is { Length: > 0 and <= MaxText } text ? text : null;

    private static IResult InvalidText() => Results.BadRequest(new { error = $"Il faut un texte de {MaxText} caractères au plus." });

    private static async Task<RulesDto> Snapshot(FapDb db)
    {
        var rules = await db.Rules.AsNoTracking().OrderBy(r => r.Position).ThenBy(r => r.Id).ToListAsync();
        return new RulesDto(rules.Select(r => new RuleDto(r.Id, r.Text, r.Position)).ToList());
    }

    private static async Task<RulesDto> List(FapDb db) => await Snapshot(db);

    /// <summary>Un nouveau commandement arrive en dernier et prévient les 4 autres.</summary>
    private static async Task<IResult> Add(RuleText body, HttpContext http, FapDb db, Notifier notifier)
    {
        if (ValidText(body) is not { } text) return InvalidText();

        if (await db.Rules.CountAsync() >= MaxRules)
        {
            return Results.Conflict(new { error = $"{MaxRules} commandements au plus." });
        }

        var last = await db.Rules.MaxAsync(r => (int?)r.Position) ?? 0;
        db.Rules.Add(new Rule { Text = text, Position = last + 1 });
        await db.SaveChangesAsync();

        var me = MemberFilter.Current(http).Id;
        var others = await db.Members.Where(m => m.Id != me).Select(m => m.Id).ToListAsync();
        await notifier.NotifyAsync(others, new PushMessage("Nouveau commandement FAP", text, "/groupe/commandements"));

        return Results.Ok(await Snapshot(db));
    }

    /// <summary>Changer le texte d'un commandement ne prévient personne.</summary>
    private static async Task<IResult> Edit(int id, RuleText body, FapDb db)
    {
        var rule = await db.Rules.FirstOrDefaultAsync(r => r.Id == id);
        if (rule is null) return Results.NotFound();
        if (ValidText(body) is not { } text) return InvalidText();

        rule.Text = text;
        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db));
    }

    /// <summary>L'admin redéfinit l'ordre : les ids doivent être exactement ceux des commandements. Aucune notification.</summary>
    private static async Task<IResult> Reorder(RuleOrder body, FapDb db)
    {
        var ids = body.Ids ?? [];
        var rules = await db.Rules.ToListAsync();
        if (ids.Count != rules.Count || ids.Distinct().Count() != ids.Count || !rules.All(r => ids.Contains(r.Id)))
        {
            return Results.BadRequest(new { error = "La liste doit contenir chaque commandement une fois, ni plus ni moins." });
        }

        for (var i = 0; i < ids.Count; i++)
        {
            rules.Single(r => r.Id == ids[i]).Position = i + 1;
        }

        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db));
    }

    private static async Task<IResult> DeleteRule(int id, FapDb db)
    {
        var rule = await db.Rules.FirstOrDefaultAsync(r => r.Id == id);
        if (rule is null) return Results.NotFound();

        db.Rules.Remove(rule);
        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db));
    }
}
