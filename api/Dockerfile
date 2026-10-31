# Build do front (servido pela própria API, mesma origem — evita bloqueio de cookie de terceiros)
FROM node:20-slim AS web-build
WORKDIR /web
COPY web/package.json web/pnpm-lock.yaml ./
RUN npx --yes pnpm@9 install --frozen-lockfile
COPY web/ .
RUN npx --yes pnpm@9 build

# Build da API
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS api-build
WORKDIR /src
COPY api/ .
RUN dotnet restore ApiPortalGastos/ApiPortalGastos.csproj
RUN dotnet publish ApiPortalGastos/ApiPortalGastos.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=api-build /app/publish .
COPY --from=web-build /web/dist ./wwwroot

EXPOSE 8080

# O Render define a variável PORT em tempo de execução; a API precisa escutar nela.
ENTRYPOINT ["sh", "-c", "ASPNETCORE_URLS=http://+:${PORT:-8080} dotnet ApiPortalGastos.dll"]
