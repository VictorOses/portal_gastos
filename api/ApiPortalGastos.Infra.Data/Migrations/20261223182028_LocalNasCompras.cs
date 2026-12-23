using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class LocalNasCompras : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Local",
                table: "lancamentos",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Local",
                table: "compras_detectadas",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Local",
                table: "lancamentos");

            migrationBuilder.DropColumn(
                name: "Local",
                table: "compras_detectadas");
        }
    }
}
