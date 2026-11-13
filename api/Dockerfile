# Image de production de l'API. Contexte de build : le dossier api/.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Fap.Api/Fap.Api.csproj Fap.Api/
RUN dotnet restore Fap.Api/Fap.Api.csproj
COPY Fap.Api/ Fap.Api/
RUN dotnet publish Fap.Api/Fap.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
# /data est le volume persistant qui porte la base SQLite.
RUN mkdir /data
ENV ConnectionStrings__Fap="Data Source=/data/fap.db"
EXPOSE 8080
ENTRYPOINT ["dotnet", "Fap.Api.dll"]
