using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class ComprasDetectadas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "chaves_de_captura",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uuid", nullable: false),
                    HashDaChave = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Prefixo = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    RevogadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UltimoUsoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_chaves_de_captura", x => x.Id);
                    table.ForeignKey(
                        name: "FK_chaves_de_captura_usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "compras_detectadas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uuid", nullable: false),
                    Loja = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Valor = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    Data = table.Column<DateOnly>(type: "date", nullable: false),
                    Hora = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                    FinalDoCartao = table.Column<string>(type: "character varying(4)", maxLength: 4, nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    ChaveDeDuplicidade = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_compras_detectadas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_compras_detectadas_usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_chaves_de_captura_HashDaChave",
                table: "chaves_de_captura",
                column: "HashDaChave",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_chaves_de_captura_UsuarioId",
                table: "chaves_de_captura",
                column: "UsuarioId");

            migrationBuilder.CreateIndex(
                name: "IX_compras_detectadas_UsuarioId_ChaveDeDuplicidade",
                table: "compras_detectadas",
                columns: new[] { "UsuarioId", "ChaveDeDuplicidade" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_compras_detectadas_UsuarioId_Status",
                table: "compras_detectadas",
                columns: new[] { "UsuarioId", "Status" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "chaves_de_captura");

            migrationBuilder.DropTable(
                name: "compras_detectadas");
        }
    }
}
