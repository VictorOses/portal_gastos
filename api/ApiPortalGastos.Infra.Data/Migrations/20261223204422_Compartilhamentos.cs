using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class Compartilhamentos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "compartilhamentos",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DonoId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConvidadoId = table.Column<Guid>(type: "uuid", nullable: true),
                    Codigo = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true),
                    CodigoExpiraEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Inicio = table.Column<string>(type: "char(7)", nullable: true),
                    Fim = table.Column<string>(type: "char(7)", nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_compartilhamentos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_compartilhamentos_usuarios_ConvidadoId",
                        column: x => x.ConvidadoId,
                        principalTable: "usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_compartilhamentos_usuarios_DonoId",
                        column: x => x.DonoId,
                        principalTable: "usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_compartilhamentos_Codigo",
                table: "compartilhamentos",
                column: "Codigo",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_compartilhamentos_ConvidadoId_aberto",
                table: "compartilhamentos",
                column: "ConvidadoId",
                unique: true,
                filter: "\"Fim\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_compartilhamentos_DonoId_aberto",
                table: "compartilhamentos",
                column: "DonoId",
                unique: true,
                filter: "\"Fim\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "compartilhamentos");
        }
    }
}
