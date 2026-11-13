using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Data;

public class FapDb(DbContextOptions<FapDb> options) : DbContext(options)
{
    public DbSet<Member> Members => Set<Member>();
    public DbSet<RecurringAvailability> RecurringAvailabilities => Set<RecurringAvailability>();
    public DbSet<AvailabilityOverride> AvailabilityOverrides => Set<AvailabilityOverride>();
    public DbSet<Poll> Polls => Set<Poll>();
    public DbSet<PollSlot> PollSlots => Set<PollSlot>();
    public DbSet<Vote> Votes => Set<Vote>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();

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

        modelBuilder.Entity<RecurringAvailability>(recurring =>
        {
            recurring.HasKey(r => new { r.MemberId, r.Slot });
            recurring.HasOne<Member>().WithMany().HasForeignKey(r => r.MemberId);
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

        modelBuilder.Entity<Vote>(vote =>
        {
            vote.HasKey(v => new { v.PollSlotId, v.MemberId });
            vote.HasOne<Member>().WithMany().HasForeignKey(v => v.MemberId);
        });
    }
}
