namespace Fap.Api.Data;

/// <summary>Un commandement FAP en vigueur. Pas d'historique : seule la liste actuelle existe.</summary>
public class Rule
{
    public int Id { get; set; }
    public required string Text { get; set; }

    /// <summary>Ordre d'affichage, croissant.</summary>
    public int Position { get; set; }
}

/// <summary>Une proposition en attente : une nouvelle règle, ou le nouveau texte d'une règle existante.</summary>
public class RuleProposal
{
    public int Id { get; set; }

    /// <summary>La règle que la proposition remplacerait ; vide pour une nouvelle règle.</summary>
    public int? RuleId { get; set; }

    public required string Text { get; set; }
    public int AuthorId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

/// <summary>Le pouce d'un membre sur une proposition. Consultatif : c'est l'admin qui tranche.</summary>
public class ProposalOpinion
{
    public int ProposalId { get; set; }
    public int MemberId { get; set; }
    public bool InFavor { get; set; }
}

/// <summary>Un cadeau acheté pour un membre, que les autres remboursent. L'outil ne gère aucun paiement.</summary>
public class GiftPot
{
    public int Id { get; set; }

    /// <summary>Le fêté : il ne doit jamais rien voir de cette cagnotte.</summary>
    public int ForMemberId { get; set; }

    public required string Title { get; set; }
    public int BuyerId { get; set; }

    /// <summary>Prix payé, en euros entiers.</summary>
    public int Amount { get; set; }

    public DateTime CreatedAtUtc { get; set; }
    public bool Closed { get; set; }
    public List<GiftShare> Shares { get; set; } = [];
}

/// <summary>La part due par un membre (ni le fêté, ni l'acheteur) et si elle est remboursée.</summary>
public class GiftShare
{
    public int PotId { get; set; }
    public int MemberId { get; set; }
    public bool Paid { get; set; }
}

/// <summary>Un trophée à décerner en fin d'année.</summary>
public class AwardCategory
{
    public int Id { get; set; }
    public int Year { get; set; }
    public required string Title { get; set; }
    public int ProposedById { get; set; }
}

/// <summary>Le vote d'un membre dans une catégorie (un seul par catégorie).</summary>
public class AwardVote
{
    public int CategoryId { get; set; }
    public int VoterId { get; set; }
    public int NomineeId { get; set; }
}
