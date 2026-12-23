using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class ChavesDeAcesso : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "chaves_de_acesso",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uuid", nullable: false),
                    Credencial = table.Column<string>(type: "character varying(1364)", maxLength: 1364, nullable: false),
                    ChavePublica = table.Column<byte[]>(type: "bytea", maxLength: 2048, nullable: false),
                    Contador = table.Column<long>(type: "bigint", nullable: false),
                    Aparelho = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    UltimoUsoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_chaves_de_acesso", x => x.Id);
                    table.ForeignKey(
                        name: "FK_chaves_de_acesso_usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_chaves_de_acesso_Credencial",
                table: "chaves_de_acesso",
                column: "Credencial",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_chaves_de_acesso_UsuarioId",
                table: "chaves_de_acesso",
                column: "UsuarioId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "chaves_de_acesso");
        }
    }
}
