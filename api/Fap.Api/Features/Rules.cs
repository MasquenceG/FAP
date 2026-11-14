using Fap.Api.Auth;
using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Features;

public record RuleDto(int Id, string Text, int Position);

public record OpinionDto(int MemberId, bool InFavor);

public record ProposalDto(int Id, int? RuleId, string Text, int AuthorId, DateTime CreatedAtUtc, IReadOnlyList<OpinionDto> Opinions);

public record RulesDto(IReadOnlyList<RuleDto> Rules, IReadOnlyList<ProposalDto> Proposals);

public record NewProposal(int? RuleId, string? Text);

public record OpinionUpdate(bool? InFavor);

public record RuleOrder(List<int>? Ids);

/// <summary>Les commandements FAP : la liste en vigueur, et les propositions que l'admin tranche seul.</summary>
public static class RuleEndpoints
{
    private const int MaxText = 140;
    private const int MaxPending = 10;

    public static void MapRules(this RouteGroupBuilder api)
    {
        api.MapGet("/rules", List);
        api.MapPost("/rules/proposals", Propose);
        api.MapPut("/rules/proposals/{id:int}/opinion", GiveOpinion);
        api.MapPost("/rules/proposals/{id:int}/accept", Accept).AddEndpointFilter<AdminFilter>();
        api.MapPost("/rules/proposals/{id:int}/reject", Reject).AddEndpointFilter<AdminFilter>();
        api.MapDelete("/rules/proposals/{id:int}", Withdraw);
        api.MapDelete("/rules/{id:int}", DeleteRule).AddEndpointFilter<AdminFilter>();
        api.MapPut("/rules/order", Reorder).AddEndpointFilter<AdminFilter>();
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

    private static async Task<RulesDto> Snapshot(FapDb db)
    {
        var rules = await db.Rules.AsNoTracking().OrderBy(r => r.Position).ThenBy(r => r.Id).ToListAsync();
        var proposals = await db.RuleProposals.AsNoTracking().OrderBy(p => p.Id).ToListAsync();
        var opinions = await db.ProposalOpinions.AsNoTracking().OrderBy(o => o.MemberId).ToListAsync();

        return new RulesDto(
            rules.Select(r => new RuleDto(r.Id, r.Text, r.Position)).ToList(),
            proposals.Select(p => new ProposalDto(
                p.Id, p.RuleId, p.Text, p.AuthorId, p.CreatedAtUtc,
                opinions.Where(o => o.ProposalId == p.Id).Select(o => new OpinionDto(o.MemberId, o.InFavor)).ToList())).ToList());
    }

    private static async Task<RulesDto> List(FapDb db) => await Snapshot(db);

    private static async Task<IResult> Propose(NewProposal body, HttpContext http, FapDb db, Notifier notifier)
    {
        var text = body.Text?.Trim();
        if (text is not { Length: > 0 and <= MaxText })
        {
            return Results.BadRequest(new { error = $"Il faut un texte de {MaxText} caractères au plus." });
        }

        if (body.RuleId is { } ruleId && !await db.Rules.AnyAsync(r => r.Id == ruleId))
        {
            return Results.BadRequest(new { error = "Cette règle n'existe pas." });
        }

        if (await db.RuleProposals.CountAsync() >= MaxPending)
        {
            return Results.BadRequest(new { error = $"{MaxPending} propositions en attente au plus : l'admin doit trancher." });
        }

        var me = MemberFilter.Current(http);
        var proposal = new RuleProposal { RuleId = body.RuleId, Text = text, AuthorId = me.Id, CreatedAtUtc = DateTime.UtcNow };
        db.RuleProposals.Add(proposal);
        await db.SaveChangesAsync();

        var admins = await db.Members.Where(m => m.IsAdmin && m.Id != me.Id).Select(m => m.Id).ToListAsync();
        await notifier.NotifyAsync(admins, new PushMessage(
            body.RuleId is null ? "Nouvelle règle proposée" : "Modification de règle proposée",
            $"{me.Name} : « {text} »",
            "/groupe/commandements"));

        return Results.Ok(await Snapshot(db));
    }

    private static async Task<IResult> GiveOpinion(int id, OpinionUpdate body, HttpContext http, FapDb db)
    {
        if (!await db.RuleProposals.AnyAsync(p => p.Id == id)) return Results.NotFound();

        var me = MemberFilter.Current(http).Id;
        var opinion = await db.ProposalOpinions.FirstOrDefaultAsync(o => o.ProposalId == id && o.MemberId == me);
        if (body.InFavor is not { } inFavor)
        {
            if (opinion is not null) db.ProposalOpinions.Remove(opinion);
        }
        else if (opinion is null)
        {
            db.ProposalOpinions.Add(new ProposalOpinion { ProposalId = id, MemberId = me, InFavor = inFavor });
        }
        else
        {
            opinion.InFavor = inFavor;
        }

        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db));
    }

    private static async Task<IResult> Accept(int id, HttpContext http, FapDb db, Notifier notifier)
    {
        var proposal = await db.RuleProposals.FirstOrDefaultAsync(p => p.Id == id);
        if (proposal is null) return Results.NotFound();

        var replaced = proposal.RuleId is { } ruleId ? await db.Rules.FirstOrDefaultAsync(r => r.Id == ruleId) : null;
        if (replaced is not null)
        {
            replaced.Text = proposal.Text;
        }
        else
        {
            var last = await db.Rules.MaxAsync(r => (int?)r.Position) ?? 0;
            db.Rules.Add(new Rule { Text = proposal.Text, Position = last + 1 });
        }

        await RemoveProposalAsync(db, proposal);

        var me = MemberFilter.Current(http).Id;
        var others = await db.Members.Where(m => m.Id != me).Select(m => m.Id).ToListAsync();
        await notifier.NotifyAsync(others, new PushMessage(
            replaced is null ? "Nouveau commandement FAP" : "Commandement FAP modifié",
            proposal.Text,
            "/groupe/commandements"));

        return Results.Ok(await Snapshot(db));
    }

    /// <summary>Un refus ne laisse aucune trace et ne prévient personne.</summary>
    private static async Task<IResult> Reject(int id, FapDb db)
    {
        var proposal = await db.RuleProposals.FirstOrDefaultAsync(p => p.Id == id);
        if (proposal is null) return Results.NotFound();

        await RemoveProposalAsync(db, proposal);
        return Results.Ok(await Snapshot(db));
    }

    private static async Task<IResult> Withdraw(int id, HttpContext http, FapDb db)
    {
        var proposal = await db.RuleProposals.FirstOrDefaultAsync(p => p.Id == id);
        if (proposal is null) return Results.NotFound();
        if (proposal.AuthorId != MemberFilter.Current(http).Id) return Results.StatusCode(StatusCodes.Status403Forbidden);

        await RemoveProposalAsync(db, proposal);
        return Results.Ok(await Snapshot(db));
    }

    private static async Task<IResult> DeleteRule(int id, FapDb db)
    {
        var rule = await db.Rules.FirstOrDefaultAsync(r => r.Id == id);
        if (rule is null) return Results.NotFound();

        var proposalIds = await db.RuleProposals.Where(p => p.RuleId == id).Select(p => p.Id).ToListAsync();
        await db.ProposalOpinions.Where(o => proposalIds.Contains(o.ProposalId)).ExecuteDeleteAsync();
        await db.RuleProposals.Where(p => p.RuleId == id).ExecuteDeleteAsync();
        db.Rules.Remove(rule);
        await db.SaveChangesAsync();
        return Results.Ok(await Snapshot(db));
    }

    private static async Task RemoveProposalAsync(FapDb db, RuleProposal proposal)
    {
        await db.ProposalOpinions.Where(o => o.ProposalId == proposal.Id).ExecuteDeleteAsync();
        db.RuleProposals.Remove(proposal);
        await db.SaveChangesAsync();
    }
}
