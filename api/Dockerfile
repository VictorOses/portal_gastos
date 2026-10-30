FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY . .
RUN dotnet restore ApiPortalGastos/ApiPortalGastos.csproj
RUN dotnet publish ApiPortalGastos/ApiPortalGastos.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .

EXPOSE 8080

# O Render define a variável PORT em tempo de execução; a API precisa escutar nela.
ENTRYPOINT ["sh", "-c", "ASPNETCORE_URLS=http://+:${PORT:-8080} dotnet ApiPortalGastos.dll"]
