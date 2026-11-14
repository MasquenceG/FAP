using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Data;

public class FapDb(DbContextOptions<FapDb> options) : DbContext(options)
{
    public DbSet<Member> Members => Set<Member>();
    public DbSet<AvailabilityOverride> AvailabilityOverrides => Set<AvailabilityOverride>();
    public DbSet<Poll> Polls => Set<Poll>();
    public DbSet<PollSlot> PollSlots => Set<PollSlot>();
    public DbSet<Vote> Votes => Set<Vote>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();
    public DbSet<Place> Places => Set<Place>();
    public DbSet<EventGuest> EventGuests => Set<EventGuest>();
    public DbSet<EventItem> EventItems => Set<EventItem>();
    public DbSet<WeekAvailability> WeekAvailabilities => Set<WeekAvailability>();
    public DbSet<Trip> Trips => Set<Trip>();
    public DbSet<TripMember> TripMembers => Set<TripMember>();
    public DbSet<TripOption> TripOptions => Set<TripOption>();
    public DbSet<TripVote> TripVotes => Set<TripVote>();
    public DbSet<TripCar> TripCars => Set<TripCar>();
    public DbSet<TripSeat> TripSeats => Set<TripSeat>();
    public DbSet<TripTask> TripTasks => Set<TripTask>();
    public DbSet<Rule> Rules => Set<Rule>();
    public DbSet<RuleProposal> RuleProposals => Set<RuleProposal>();
    public DbSet<ProposalOpinion> ProposalOpinions => Set<ProposalOpinion>();
    public DbSet<GiftPot> GiftPots => Set<GiftPot>();
    public DbSet<GiftShare> GiftShares => Set<GiftShare>();
    public DbSet<AwardCategory> AwardCategories => Set<AwardCategory>();
    public DbSet<AwardVote> AwardVotes => Set<AwardVote>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Member>(member =>
        {
            member.Property(m => m.Name).HasMaxLength(50);
            member.Property(m => m.Icon).HasMaxLength(50);
            member.Property(m => m.AccessKey).HasMaxLength(100);
            member.HasIndex(m => m.Name).IsUnique();
            member.HasIndex(m => m.AccessKey).IsUnique();
        });

        modelBuilder.Entity<AvailabilityOverride>(over =>
        {
            over.HasKey(o => new { o.MemberId, o.Date, o.Part });
            over.HasOne<Member>().WithMany().HasForeignKey(o => o.MemberId);
        });

        modelBuilder.Entity<Poll>(poll =>
        {
            poll.Property(p => p.Title).HasMaxLength(60);
            poll.HasOne<Member>().WithMany().HasForeignKey(p => p.CreatedById);
            poll.HasOne<Member>().WithMany().HasForeignKey(p => p.HostId);
            poll.HasMany(p => p.Slots).WithOne().HasForeignKey(s => s.PollId);
            poll.Property(p => p.ShareToken).HasMaxLength(50);
            poll.HasIndex(p => p.ShareToken);
        });

        modelBuilder.Entity<PushSubscription>(push =>
        {
            push.Property(p => p.Endpoint).HasMaxLength(1000);
            push.HasIndex(p => p.Endpoint).IsUnique();
            push.HasOne<Member>().WithMany().HasForeignKey(p => p.MemberId);
        });

        modelBuilder.Entity<AppSetting>(setting =>
        {
            setting.HasKey(s => s.Key);
            setting.Property(s => s.Key).HasMaxLength(100);
        });

        modelBuilder.Entity<PollSlot>(slot =>
        {
            slot.HasIndex(s => new { s.PollId, s.Date, s.Part }).IsUnique();
            slot.HasMany(s => s.Votes).WithOne().HasForeignKey(v => v.PollSlotId);
        });

        modelBuilder.Entity<Place>(place =>
        {
            place.HasKey(p => p.MemberId);
            place.HasOne<Member>().WithMany().HasForeignKey(p => p.MemberId);
            place.Property(p => p.Name).HasMaxLength(60);
            place.Property(p => p.Address).HasMaxLength(200);
            place.Property(p => p.Parking).HasMaxLength(200);
            place.Property(p => p.Notes).HasMaxLength(500);
        });

        modelBuilder.Entity<EventGuest>(guest =>
        {
            guest.HasKey(g => new { g.PollId, g.MemberId });
            guest.HasOne<Poll>().WithMany().HasForeignKey(g => g.PollId);
            guest.HasOne<Member>().WithMany().HasForeignKey(g => g.MemberId);
        });

        modelBuilder.Entity<EventItem>(item =>
        {
            item.Property(i => i.Label).HasMaxLength(80);
            item.HasOne<Poll>().WithMany().HasForeignKey(i => i.PollId);
            item.HasOne<Member>().WithMany().HasForeignKey(i => i.MemberId);
            item.HasOne<Member>().WithMany().HasForeignKey(i => i.CreatedById);
        });

        modelBuilder.Entity<WeekAvailability>(week =>
        {
            week.HasKey(w => new { w.MemberId, w.WeekStart });
            week.HasOne<Member>().WithMany().HasForeignKey(w => w.MemberId);
        });

        modelBuilder.Entity<Trip>(trip =>
        {
            trip.Property(t => t.Title).HasMaxLength(60);
            trip.Property(t => t.Destination).HasMaxLength(80);
            trip.Property(t => t.AlbumUrl).HasMaxLength(300);
            trip.HasMany(t => t.Members).WithOne().HasForeignKey(m => m.TripId);
            trip.HasMany(t => t.Options).WithOne().HasForeignKey(o => o.TripId);
            trip.HasMany(t => t.Cars).WithOne().HasForeignKey(c => c.TripId);
            trip.HasMany(t => t.Tasks).WithOne().HasForeignKey(t => t.TripId);
        });

        modelBuilder.Entity<TripMember>(member =>
        {
            member.HasKey(m => new { m.TripId, m.MemberId });
            member.HasOne<Member>().WithMany().HasForeignKey(m => m.MemberId);
        });

        modelBuilder.Entity<TripOption>(option =>
        {
            option.Property(o => o.Label).HasMaxLength(80);
            option.Property(o => o.Url).HasMaxLength(300);
            option.Property(o => o.Note).HasMaxLength(200);
            option.HasOne<Member>().WithMany().HasForeignKey(o => o.CreatedById);
            option.HasMany(o => o.Votes).WithOne().HasForeignKey(v => v.OptionId);
        });

        modelBuilder.Entity<TripVote>(vote =>
        {
            vote.HasKey(v => new { v.OptionId, v.MemberId });
            vote.HasOne<Member>().WithMany().HasForeignKey(v => v.MemberId);
        });

        modelBuilder.Entity<TripCar>(car =>
        {
            car.HasIndex(c => new { c.TripId, c.DriverId }).IsUnique();
            car.HasOne<Member>().WithMany().HasForeignKey(c => c.DriverId);
            car.HasMany(c => c.Passengers).WithOne().HasForeignKey(s => s.CarId);
        });

        modelBuilder.Entity<TripSeat>(seat =>
        {
            seat.HasKey(s => new { s.CarId, s.MemberId });
            seat.HasOne<Member>().WithMany().HasForeignKey(s => s.MemberId);
        });

        modelBuilder.Entity<TripTask>(task =>
        {
            task.Property(t => t.Label).HasMaxLength(100);
            task.HasOne<Member>().WithMany().HasForeignKey(t => t.AssigneeId);
        });

        modelBuilder.Entity<Rule>(rule => rule.Property(r => r.Text).HasMaxLength(140));

        modelBuilder.Entity<RuleProposal>(proposal =>
        {
            proposal.Property(p => p.Text).HasMaxLength(140);
            proposal.HasOne<Member>().WithMany().HasForeignKey(p => p.AuthorId);
            // Supprimer une règle emporte les propositions qui la visaient.
            proposal.HasOne<Rule>().WithMany().HasForeignKey(p => p.RuleId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ProposalOpinion>(opinion =>
        {
            opinion.HasKey(o => new { o.ProposalId, o.MemberId });
            opinion.HasOne<RuleProposal>().WithMany().HasForeignKey(o => o.ProposalId).OnDelete(DeleteBehavior.Cascade);
            opinion.HasOne<Member>().WithMany().HasForeignKey(o => o.MemberId);
        });

        modelBuilder.Entity<GiftPot>(pot =>
        {
            pot.Property(p => p.Title).HasMaxLength(80);
            pot.HasOne<Member>().WithMany().HasForeignKey(p => p.ForMemberId);
            pot.HasOne<Member>().WithMany().HasForeignKey(p => p.BuyerId);
            pot.HasMany(p => p.Shares).WithOne().HasForeignKey(s => s.PotId);
        });

        modelBuilder.Entity<GiftShare>(share =>
        {
            share.HasKey(s => new { s.PotId, s.MemberId });
            share.HasOne<Member>().WithMany().HasForeignKey(s => s.MemberId);
        });

        modelBuilder.Entity<AwardCategory>(category =>
        {
            category.Property(c => c.Title).HasMaxLength(80);
            category.HasIndex(c => c.Year);
            category.HasOne<Member>().WithMany().HasForeignKey(c => c.ProposedById);
        });

        modelBuilder.Entity<AwardVote>(vote =>
        {
            vote.HasKey(v => new { v.CategoryId, v.VoterId });
            vote.HasOne<AwardCategory>().WithMany().HasForeignKey(v => v.CategoryId).OnDelete(DeleteBehavior.Cascade);
            vote.HasOne<Member>().WithMany().HasForeignKey(v => v.VoterId);
            vote.HasOne<Member>().WithMany().HasForeignKey(v => v.NomineeId);
        });

        modelBuilder.Entity<Vote>(vote =>
        {
            vote.HasKey(v => new { v.PollSlotId, v.MemberId });
            vote.HasOne<Member>().WithMany().HasForeignKey(v => v.MemberId);
        });
    }
}
