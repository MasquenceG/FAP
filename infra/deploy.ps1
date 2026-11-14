# Déploie FAP sur Azure depuis le checkout courant : image de l'API, infrastructure, front.
# Prérequis : Docker lancé, `az login` fait. À lancer depuis la racine du dépôt :
#   powershell -ExecutionPolicy Bypass -File infra/deploy.ps1
param(
    [string]$ResourceGroup = 'rg-fap',
    [string]$Location = 'francecentral'
)

$ErrorActionPreference = 'Stop'
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "Échec : $what" } }

$tag = git rev-parse --short HEAD

az group create -n $ResourceGroup -l $Location -o none; Check 'groupe de ressources'

# Premier passage : le registre doit exister avant de recevoir l'image, l'API vient après.
$registry = az acr list -g $ResourceGroup --query '[0].name' -o tsv
if (-not $registry) {
    az deployment group create -g $ResourceGroup -n fap-registre -f infra/main.bicep -p deployApi=false -o none; Check 'registre'
    $registry = az acr list -g $ResourceGroup --query '[0].name' -o tsv
}

$image = "$registry.azurecr.io/fap-api:$tag"
az acr login -n $registry; Check 'connexion au registre'
docker build -t $image api; Check "build de l'image"
docker push $image; Check "envoi de l'image"

# La clé admin est tirée au sort une fois, puis relue dans le secret de la Container App.
$adminKey = az containerapp secret show -n fap-api -g $ResourceGroup --secret-name admin-key --query value -o tsv 2>$null
if (-not $adminKey) {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $adminKey = -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

$out = az deployment group create -g $ResourceGroup -n fap-complet -f infra/main.bicep -p apiImageTag=$tag adminKey=$adminKey --query properties.outputs -o json | ConvertFrom-Json
Check 'infrastructure'
$apiUrl = $out.apiUrl.value
$webUrl = $out.webUrl.value

# Le front connaît l'adresse de l'API au build. Projet compose à part pour ne pas toucher à la pile de dev.
docker compose -p fapdeploy run --rm --no-deps -e VITE_API_URL=$apiUrl web sh -c 'npm install --silent && npm run build'; Check 'build du front'
docker compose -p fapdeploy down -v

$env:SWA_CLI_DEPLOYMENT_TOKEN = az staticwebapp secrets list -n $out.staticWebAppName.value -g $ResourceGroup --query properties.apiKey -o tsv
docker run --rm -e SWA_CLI_DEPLOYMENT_TOKEN -v "${PWD}\web\dist:/dist" node:22 npx -y '@azure/static-web-apps-cli@2' deploy /dist --env production
$env:SWA_CLI_DEPLOYMENT_TOKEN = $null
Check 'publication du front'

"Front : $webUrl"
"API   : $apiUrl"
