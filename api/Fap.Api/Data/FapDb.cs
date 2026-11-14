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

        modelBuilder.Entity<Vote>(vote =>
        {
            vote.HasKey(v => new { v.PollSlotId, v.MemberId });
            vote.HasOne<Member>().WithMany().HasForeignKey(v => v.MemberId);
        });
    }
}
