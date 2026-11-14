using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Fap.Api.Migrations
{
    /// <inheritdoc />
    public partial class Vacances : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Trips",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Title = table.Column<string>(type: "TEXT", maxLength: 60, nullable: false),
                    Kind = table.Column<int>(type: "INTEGER", nullable: false),
                    Status = table.Column<int>(type: "INTEGER", nullable: false),
                    Stage = table.Column<int>(type: "INTEGER", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                    StageOpenedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    BudgetPerPerson = table.Column<int>(type: "INTEGER", nullable: true),
                    Destination = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    ChosenLodgingId = table.Column<int>(type: "INTEGER", nullable: true),
                    FinalCost = table.Column<int>(type: "INTEGER", nullable: true),
                    AlbumUrl = table.Column<string>(type: "TEXT", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Trips", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "WeekAvailabilities",
                columns: table => new
                {
                    MemberId = table.Column<int>(type: "INTEGER", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "TEXT", nullable: false),
                    Status = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WeekAvailabilities", x => new { x.MemberId, x.WeekStart });
                    table.ForeignKey(
                        name: "FK_WeekAvailabilities_Members_MemberId",
                        column: x => x.MemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TripCars",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    TripId = table.Column<int>(type: "INTEGER", nullable: false),
                    DriverId = table.Column<int>(type: "INTEGER", nullable: false),
                    Seats = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TripCars", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TripCars_Members_DriverId",
                        column: x => x.DriverId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TripCars_Trips_TripId",
                        column: x => x.TripId,
                        principalTable: "Trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TripMembers",
                columns: table => new
                {
                    TripId = table.Column<int>(type: "INTEGER", nullable: false),
                    MemberId = table.Column<int>(type: "INTEGER", nullable: false),
                    Going = table.Column<bool>(type: "INTEGER", nullable: false),
                    GuestCount = table.Column<int>(type: "INTEGER", nullable: false),
                    SkiLevel = table.Column<int>(type: "INTEGER", nullable: true),
                    NeedsRental = table.Column<bool>(type: "INTEGER", nullable: false),
                    NeedsPass = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TripMembers", x => new { x.TripId, x.MemberId });
                    table.ForeignKey(
                        name: "FK_TripMembers_Members_MemberId",
                        column: x => x.MemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TripMembers_Trips_TripId",
                        column: x => x.TripId,
                        principalTable: "Trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TripOptions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    TripId = table.Column<int>(type: "INTEGER", nullable: false),
                    Stage = table.Column<int>(type: "INTEGER", nullable: false),
                    Label = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    CreatedById = table.Column<int>(type: "INTEGER", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    Amount = table.Column<int>(type: "INTEGER", nullable: true),
                    Url = table.Column<string>(type: "TEXT", maxLength: 300, nullable: true),
                    Note = table.Column<string>(type: "TEXT", maxLength: 200, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TripOptions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TripOptions_Members_CreatedById",
                        column: x => x.CreatedById,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TripOptions_Trips_TripId",
                        column: x => x.TripId,
                        principalTable: "Trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TripTasks",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    TripId = table.Column<int>(type: "INTEGER", nullable: false),
                    Label = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    AssigneeId = table.Column<int>(type: "INTEGER", nullable: true),
                    DueDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                    Done = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TripTasks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TripTasks_Members_AssigneeId",
                        column: x => x.AssigneeId,
                        principalTable: "Members",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_TripTasks_Trips_TripId",
                        column: x => x.TripId,
                        principalTable: "Trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TripSeats",
                columns: table => new
                {
                    CarId = table.Column<int>(type: "INTEGER", nullable: false),
                    MemberId = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TripSeats", x => new { x.CarId, x.MemberId });
                    table.ForeignKey(
                        name: "FK_TripSeats_Members_MemberId",
                        column: x => x.MemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TripSeats_TripCars_CarId",
                        column: x => x.CarId,
                        principalTable: "TripCars",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TripVotes",
                columns: table => new
                {
                    OptionId = table.Column<int>(type: "INTEGER", nullable: false),
                    MemberId = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TripVotes", x => new { x.OptionId, x.MemberId });
                    table.ForeignKey(
                        name: "FK_TripVotes_Members_MemberId",
                        column: x => x.MemberId,
                        principalTable: "Members",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TripVotes_TripOptions_OptionId",
                        column: x => x.OptionId,
                        principalTable: "TripOptions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TripCars_DriverId",
                table: "TripCars",
                column: "DriverId");

            migrationBuilder.CreateIndex(
                name: "IX_TripCars_TripId_DriverId",
                table: "TripCars",
                columns: new[] { "TripId", "DriverId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TripMembers_MemberId",
                table: "TripMembers",
                column: "MemberId");

            migrationBuilder.CreateIndex(
                name: "IX_TripOptions_CreatedById",
                table: "TripOptions",
                column: "CreatedById");

            migrationBuilder.CreateIndex(
                name: "IX_TripOptions_TripId",
                table: "TripOptions",
                column: "TripId");

            migrationBuilder.CreateIndex(
                name: "IX_TripSeats_MemberId",
                table: "TripSeats",
                column: "MemberId");

            migrationBuilder.CreateIndex(
                name: "IX_TripTasks_AssigneeId",
                table: "TripTasks",
                column: "AssigneeId");

            migrationBuilder.CreateIndex(
                name: "IX_TripTasks_TripId",
                table: "TripTasks",
                column: "TripId");

            migrationBuilder.CreateIndex(
                name: "IX_TripVotes_MemberId",
                table: "TripVotes",
                column: "MemberId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TripMembers");

            migrationBuilder.DropTable(
                name: "TripSeats");

            migrationBuilder.DropTable(
                name: "TripTasks");

            migrationBuilder.DropTable(
                name: "TripVotes");

            migrationBuilder.DropTable(
                name: "WeekAvailabilities");

            migrationBuilder.DropTable(
                name: "TripCars");

            migrationBuilder.DropTable(
                name: "TripOptions");

            migrationBuilder.DropTable(
                name: "Trips");
        }
    }
}
