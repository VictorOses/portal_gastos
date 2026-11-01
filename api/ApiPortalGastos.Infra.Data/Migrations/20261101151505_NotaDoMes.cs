using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class NotaDoMes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Nota",
                table: "meses",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Nota",
                table: "meses");
        }
    }
}
