using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class IdentificacoesDeCartao : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "NomeDoCartao",
                table: "compras_detectadas",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "identificacoes_de_cartao",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uuid", nullable: false),
                    CartaoId = table.Column<Guid>(type: "uuid", nullable: false),
                    Texto = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    Chave = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_identificacoes_de_cartao", x => x.Id);
                    table.ForeignKey(
                        name: "FK_identificacoes_de_cartao_cartoes_CartaoId",
                        column: x => x.CartaoId,
                        principalTable: "cartoes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_identificacoes_de_cartao_usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_identificacoes_de_cartao_CartaoId",
                table: "identificacoes_de_cartao",
                column: "CartaoId");

            migrationBuilder.CreateIndex(
                name: "IX_identificacoes_de_cartao_UsuarioId_Chave",
                table: "identificacoes_de_cartao",
                columns: new[] { "UsuarioId", "Chave" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "identificacoes_de_cartao");

            migrationBuilder.DropColumn(
                name: "NomeDoCartao",
                table: "compras_detectadas");
        }
    }
}
