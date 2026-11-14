using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Fap.Api.Migrations
{
    /// <inheritdoc />
    public partial class VieDuGroupe : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "BirthDay",
                table: "Members",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "BirthMonth",
                table: "Members",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "BirthdayDayNotifiedFor",
                table: "Members",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "BirthdayWeekNotifiedFor",
                table: "Members",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AwardCategories",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Year = table.Column<int>(type: "INTEGER", nullable: false),
                    Title = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    ProposedById = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AwardCategories", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AwardCategories_Members_ProposedById",
                        column: x => x.ProposedById,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GiftPots",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    ForMemberId = table.Column<int>(type: "INTEGER", nullable: false),
                    Title = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    BuyerId = table.Column<int>(type: "INTEGER", nullable: false),
                    Amount = table.Column<int>(type: "INTEGER", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                    Closed = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GiftPots", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GiftPots_Members_BuyerId",
                        column: x => x.BuyerId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_GiftPots_Members_ForMemberId",
                        column: x => x.ForMemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Rules",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Text = table.Column<string>(type: "TEXT", maxLength: 140, nullable: false),
                    Position = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Rules", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AwardVotes",
                columns: table => new
                {
                    CategoryId = table.Column<int>(type: "INTEGER", nullable: false),
                    VoterId = table.Column<int>(type: "INTEGER", nullable: false),
                    NomineeId = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AwardVotes", x => new { x.CategoryId, x.VoterId });
                    table.ForeignKey(
                        name: "FK_AwardVotes_AwardCategories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "AwardCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_AwardVotes_Members_NomineeId",
                        column: x => x.NomineeId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_AwardVotes_Members_VoterId",
                        column: x => x.VoterId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GiftShares",
                columns: table => new
                {
                    PotId = table.Column<int>(type: "INTEGER", nullable: false),
                    MemberId = table.Column<int>(type: "INTEGER", nullable: false),
                    Paid = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GiftShares", x => new { x.PotId, x.MemberId });
                    table.ForeignKey(
                        name: "FK_GiftShares_GiftPots_PotId",
                        column: x => x.PotId,
                        principalTable: "GiftPots",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_GiftShares_Members_MemberId",
                        column: x => x.MemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "RuleProposals",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    RuleId = table.Column<int>(type: "INTEGER", nullable: true),
                    Text = table.Column<string>(type: "TEXT", maxLength: 140, nullable: false),
                    AuthorId = table.Column<int>(type: "INTEGER", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RuleProposals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RuleProposals_Members_AuthorId",
                        column: x => x.AuthorId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_RuleProposals_Rules_RuleId",
                        column: x => x.RuleId,
                        principalTable: "Rules",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ProposalOpinions",
                columns: table => new
                {
                    ProposalId = table.Column<int>(type: "INTEGER", nullable: false),
                    MemberId = table.Column<int>(type: "INTEGER", nullable: false),
                    InFavor = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProposalOpinions", x => new { x.ProposalId, x.MemberId });
                    table.ForeignKey(
                        name: "FK_ProposalOpinions_Members_MemberId",
                        column: x => x.MemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ProposalOpinions_RuleProposals_ProposalId",
                        column: x => x.ProposalId,
                        principalTable: "RuleProposals",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AwardCategories_ProposedById",
                table: "AwardCategories",
                column: "ProposedById");

            migrationBuilder.CreateIndex(
                name: "IX_AwardCategories_Year",
                table: "AwardCategories",
                column: "Year");

            migrationBuilder.CreateIndex(
                name: "IX_AwardVotes_NomineeId",
                table: "AwardVotes",
                column: "NomineeId");

            migrationBuilder.CreateIndex(
                name: "IX_AwardVotes_VoterId",
                table: "AwardVotes",
                column: "VoterId");

            migrationBuilder.CreateIndex(
                name: "IX_GiftPots_BuyerId",
                table: "GiftPots",
                column: "BuyerId");

            migrationBuilder.CreateIndex(
                name: "IX_GiftPots_ForMemberId",
                table: "GiftPots",
                column: "ForMemberId");

            migrationBuilder.CreateIndex(
                name: "IX_GiftShares_MemberId",
                table: "GiftShares",
                column: "MemberId");

            migrationBuilder.CreateIndex(
                name: "IX_ProposalOpinions_MemberId",
                table: "ProposalOpinions",
                column: "MemberId");

            migrationBuilder.CreateIndex(
                name: "IX_RuleProposals_AuthorId",
                table: "RuleProposals",
                column: "AuthorId");

            migrationBuilder.CreateIndex(
                name: "IX_RuleProposals_RuleId",
                table: "RuleProposals",
                column: "RuleId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AwardVotes");

            migrationBuilder.DropTable(
                name: "GiftShares");

            migrationBuilder.DropTable(
                name: "ProposalOpinions");

            migrationBuilder.DropTable(
                name: "AwardCategories");

            migrationBuilder.DropTable(
                name: "GiftPots");

            migrationBuilder.DropTable(
                name: "RuleProposals");

            migrationBuilder.DropTable(
                name: "Rules");

            migrationBuilder.DropColumn(
                name: "BirthDay",
                table: "Members");

            migrationBuilder.DropColumn(
                name: "BirthMonth",
                table: "Members");

            migrationBuilder.DropColumn(
                name: "BirthdayDayNotifiedFor",
                table: "Members");

            migrationBuilder.DropColumn(
                name: "BirthdayWeekNotifiedFor",
                table: "Members");
        }
    }
}
