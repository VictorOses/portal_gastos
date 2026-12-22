using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ApiPortalGastos.Infra.Data.Migrations
{
    /// <inheritdoc />
    public partial class CartaoPorItem : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CartaoId",
                table: "itens_lancamento",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_itens_lancamento_CartaoId",
                table: "itens_lancamento",
                column: "CartaoId");

            migrationBuilder.AddForeignKey(
                name: "FK_itens_lancamento_cartoes_CartaoId",
                table: "itens_lancamento",
                column: "CartaoId",
                principalTable: "cartoes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_itens_lancamento_cartoes_CartaoId",
                table: "itens_lancamento");

            migrationBuilder.DropIndex(
                name: "IX_itens_lancamento_CartaoId",
                table: "itens_lancamento");

            migrationBuilder.DropColumn(
                name: "CartaoId",
                table: "itens_lancamento");
        }
    }
}
