using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Data;

public class FapDb(DbContextOptions<FapDb> options) : DbContext(options)
{
    public DbSet<Member> Members => Set<Member>();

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
    }
}
