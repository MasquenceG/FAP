// Infrastructure de FAP, à déployer dans un groupe de ressources dédié.
//   - Static Web App (offre gratuite) : le front PWA
//   - Container App, une seule réplique : l'API
//   - Partage Azure Files : la base SQLite

@description('Région des ressources.')
param location string = resourceGroup().location

@description('Région de la Static Web App (liste de régions restreinte).')
param staticWebAppLocation string = 'westeurope'

@description('Étiquette de l\'image fap-api dans le registre du groupe.')
param apiImageTag string = 'latest'

@description('Faux au tout premier passage : le registre doit exister et recevoir l\'image avant que l\'API démarre.')
param deployApi bool = true

@description('Clé du lien personnel de l\'admin. Elle lui donne accès aux liens des autres membres.')
@secure()
param adminKey string = ''

@description('Domaine perso du front (CNAME vers la Static Web App déjà en place). Vide : adresse Azure seule.')
param customDomain string = 'fap.masquence.fr'

var suffix = uniqueString(resourceGroup().id)
var defaultWebUrl = 'https://${web.properties.defaultHostname}'
var publicUrl = empty(customDomain) ? defaultWebUrl : 'https://${customDomain}'
var shareName = 'fap-data'

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: 'fap${suffix}'
  location: location
  sku: {
    name: 'Basic'
  }
  properties: {
    adminUserEnabled: true
  }
}

resource web 'Microsoft.Web/staticSites@2023-12-01' = {
  name: 'fap-web-${suffix}'
  location: staticWebAppLocation
  sku: {
    name: 'Free'
    tier: 'Free'
  }
  properties: {}

  resource domain 'customDomains' = if (!empty(customDomain)) {
    name: customDomain
    properties: {}
  }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'fap${suffix}'
  location: location
  kind: 'StorageV2'
  sku: {
    name: 'Standard_LRS'
  }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
  }

  resource files 'fileServices' = {
    name: 'default'

    resource share 'shares' = {
      name: shareName
      properties: {
        shareQuota: 1
      }
    }
  }
}

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'fap-logs-${suffix}'
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
  }
}

resource environment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: 'fap-env-${suffix}'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }

  resource data 'storages' = {
    name: 'data'
    properties: {
      azureFile: {
        accountName: storage.name
        accountKey: storage.listKeys().keys[0].value
        shareName: shareName
        accessMode: 'ReadWrite'
      }
    }
  }
}

resource api 'Microsoft.App/containerApps@2024-03-01' = if (deployApi) {
  name: 'fap-api'
  location: location
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      ingress: {
        external: true
        targetPort: 8080
      }
      secrets: [
        {
          name: 'admin-key'
          value: adminKey
        }
        {
          name: 'registry-password'
          value: registry.listCredentials().passwords[0].value
        }
      ]
      registries: [
        {
          server: registry.properties.loginServer
          username: registry.listCredentials().username
          passwordSecretRef: 'registry-password'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'api'
          image: '${registry.properties.loginServer}/fap-api:${apiImageTag}'
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          env: [
            {
              name: 'App__PublicUrl'
              value: publicUrl
            }
            {
              // L'adresse Azure d'origine reste utilisable derrière le domaine perso.
              name: 'App__ExtraOrigins'
              value: defaultWebUrl
            }
            {
              name: 'App__AdminKey'
              secretRef: 'admin-key'
            }
          ]
          volumeMounts: [
            {
              volumeName: 'data'
              mountPath: '/data'
            }
          ]
        }
      ]
      volumes: [
        {
          name: 'data'
          storageName: environment::data.name
          storageType: 'AzureFile'
          // SQLite verrouille des plages d'octets, ce que SMB gère mal : sans nobrl, « database is locked ».
          mountOptions: 'nobrl'
        }
      ]
      // SQLite n'accepte qu'un seul processus en écriture : ne jamais dépasser une réplique.
      scale: {
        minReplicas: 1
        maxReplicas: 1
      }
    }
  }
}

output webUrl string = publicUrl
output apiUrl string = deployApi ? 'https://${api!.properties.configuration.ingress.fqdn}' : ''
output staticWebAppName string = web.name
output registryName string = registry.name
output registryServer string = registry.properties.loginServer
