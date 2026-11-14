using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Fap.Api.Migrations
{
    /// <inheritdoc />
    public partial class RetoursV4 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Les clôtures d'année des awards vivaient dans AppSettings (awards.{année}.closed).
            migrationBuilder.Sql("DELETE FROM \"AppSettings\" WHERE \"Key\" LIKE 'awards.%';");

            migrationBuilder.DropTable(
                name: "AwardVotes");

            migrationBuilder.DropTable(
                name: "AwardCategories");

            migrationBuilder.DropColumn(
                name: "Notes",
                table: "Places");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Notes",
                table: "Places",
                type: "TEXT",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "AwardCategories",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    ProposedById = table.Column<int>(type: "INTEGER", nullable: false),
                    Title = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    Year = table.Column<int>(type: "INTEGER", nullable: false)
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
        }
    }
}
