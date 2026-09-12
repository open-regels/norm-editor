param location string

@description('Name of app')
param name string

@description('Image tag to deploy. Defaults to latest.')
param imageTag string = 'latest'

@secure()
param triplyKeyR string

@secure()
param registryPassword string

param registryName string

@description('App environment')
param environment string

@description('pull identity')
param acrPullIdentity object

@description('DNS zone name — the domain to create (e.g. example.com). Must be a domain you own.')
param dnsZoneName string

@description('Base64-encoded PFX certificate for HTTPS termination on the Application Gateway.')
@secure()
param sslCertificateData string

@description('Password for the PFX certificate.')
@secure()
param sslCertificatePassword string

@description('Container App revision suffix — must change each deploy to force a new revision and a fresh image pull.')
param revisionSuffix string = utcNow('yyyyMMddHHmmss')

@description('Vault name')
param vaultName string = take('vault${name}${uniqueString(resourceGroup().id)}', 24)

@description('Storage account for Azure Files shares. Must be globally unique, 3–24 lowercase alphanumeric characters.')
param storageAccountName string = take('${name}${uniqueString(resourceGroup().id)}', 24)

@description('Azure Files share holding the NLP model, mounted read-write into nlp-api.')
param nlpModelShareName string = 'nlp-models'

@description('Quota (GiB) for the NLP model file share.')
param nlpModelShareQuota int = 5

var acrServer = '${registryName}.azurecr.io'
var appGwName = '${name}-appgw'
// ACA revision suffix must be lowercase, start with a letter, and be unique per
// deploy. Prefix with 'r' so a numeric timestamp/sha is always valid.
var revSuffix = toLower('r${revisionSuffix}')

// // ── Managed identity ─────────────────────────────────────────────────────────
// resource acrPullIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
//   name: '${name}-acr-pull'
//   location: location
// }

// // ── Container registry ───────────────────────────────────────────────────────
// resource acr 'Microsoft.ContainerRegistry/registries@2021-08-01-preview' = {
//   name: registryName
//   location: location
//   sku: { name: 'Standard' }
//   properties: {
//     adminUserEnabled: true
//     anonymousPullEnabled: true
//     dataEndpointEnabled: false
//     encryption: { status: 'disabled' }
//     networkRuleBypassOptions: 'AzureServices'
//     publicNetworkAccess: 'Enabled'
//     zoneRedundancy: 'Disabled'
//     policies: {
//       exportPolicy:    { status: 'enabled' }
//       quarantinePolicy: { status: 'disabled' }
//       retentionPolicy:  { status: 'disabled' }
//       trustPolicy:      { status: 'disabled' }
//     }
//   }
// }

// resource acrPullRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
//   name: guid(acr.id, acrPullIdentity.id, 'acrpull')
//   scope: acr
//   properties: {
//     roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '7f951dda-4ed3-4680-a7ca-43fe172d538d')
//     principalId: acrPullIdentity.properties.principalId
//     principalType: 'ServicePrincipal'
//   }
// }

// ── Key Vault ────────────────────────────────────────────────────────────────
resource vault 'Microsoft.KeyVault/vaults@2023-02-01' = {
  name: vaultName
  location: location
  properties: {
    sku: { family: 'A', name: 'standard' }
    tenantId: deployer().tenantId
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    enableRbacAuthorization: false
    createMode: 'default'
    publicNetworkAccess: 'Enabled'
    enabledForDeployment: false
    enabledForDiskEncryption: false
    enabledForTemplateDeployment: false
    accessPolicies: [{
      objectId: deployer().objectId
      tenantId: deployer().tenantId
      permissions: {
        certificates: []
        keys: []
        secrets: ['Get', 'Set', 'Delete', 'Purge']
        storage: []
      }
    }]
  }
}

resource passwordSecret 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: vault
  name: 'password'
  properties: { value: registryPassword }
}

resource usernameSecret 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: vault
  name: 'username'
  properties: { value: registryName }
}

// ── Log Analytics ─────────────────────────────────────────────────────────────
resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2022-10-01' = {
  name: '${name}-logs'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

// ── VNet ─────────────────────────────────────────────────────────────────────
// App Gateway requires a dedicated /24 subnet.
// ACA Consumption environment requires a /23 subnet.
resource nsgAppGw 'Microsoft.Network/networkSecurityGroups@2023-05-01' = {
  name: '${name}-nsg-appgw'
  location: location
  properties: {
    securityRules: [
      {
        name: 'AllowGatewayManager'
        properties: {
          priority: 100
          protocol: '*'
          access: 'Allow'
          direction: 'Inbound'
          sourceAddressPrefix: 'GatewayManager'
          sourcePortRange: '*'
          destinationAddressPrefix: '*'
          destinationPortRange: '65200-65535'
        }
      }
      {
        name: 'AllowAzureLoadBalancer'
        properties: {
          priority: 110
          protocol: '*'
          access: 'Allow'
          direction: 'Inbound'
          sourceAddressPrefix: 'AzureLoadBalancer'
          sourcePortRange: '*'
          destinationAddressPrefix: '*'
          destinationPortRange: '*'
        }
      }
      {
        name: 'AllowHTTP'
        properties: {
          priority: 120
          protocol: 'Tcp'
          access: 'Allow'
          direction: 'Inbound'
          sourceAddressPrefix: 'Internet'
          sourcePortRange: '*'
          destinationAddressPrefix: '*'
          destinationPortRange: '80'
        }
      }
      {
        name: 'AllowHTTPS'
        properties: {
          priority: 130
          protocol: 'Tcp'
          access: 'Allow'
          direction: 'Inbound'
          sourceAddressPrefix: 'Internet'
          sourcePortRange: '*'
          destinationAddressPrefix: '*'
          destinationPortRange: '443'
        }
      }
    ]
  }
}

resource vnet 'Microsoft.Network/virtualNetworks@2023-05-01' = {
  name: '${name}-vnet'
  location: location
  properties: {
    addressSpace: { addressPrefixes: ['10.0.0.0/16'] }
    subnets: [
      {
        name: 'appgw-subnet'
        properties: {
          addressPrefix: '10.0.0.0/24'
          networkSecurityGroup: { id: nsgAppGw.id }
        }
      }
      {
        name: 'aca-subnet'
        properties: {
          addressPrefix: '10.0.2.0/23'
          delegations: [
            {
              name: 'Microsoft.App.environments'
              properties: {
                serviceName: 'Microsoft.App/environments'
              }
            }
          ]
        }
      }
    ]
  }
}

// ── Storage (Azure Files for the NLP model) ──────────────────────────────────
resource storageAccount 'Microsoft.Storage/storageAccounts@2023-01-01' = {
  name: storageAccountName
  location: location
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    allowSharedKeyAccess: true // ACA mounts the share using the account key
    minimumTlsVersion: 'TLS1_2'
  }
}

resource fileService 'Microsoft.Storage/storageAccounts/fileServices@2023-01-01' = {
  parent: storageAccount
  name: 'default'
}

resource nlpModelShare 'Microsoft.Storage/storageAccounts/fileServices/shares@2023-01-01' = {
  parent: fileService
  name: nlpModelShareName
  properties: {
    shareQuota: nlpModelShareQuota
    enabledProtocols: 'SMB'
  }
}

// ── Container Apps Environment (internal — only reachable within the VNet) ───
resource env 'Microsoft.App/managedEnvironments@2023-05-01' = {
  name: '${name}-private-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
    vnetConfiguration: {
      infrastructureSubnetId: '${vnet.id}/subnets/aca-subnet'
      internal: true
    }
  }
}

// Expose the model file share to the Container Apps environment so nlp-api can
// mount it as an AzureFile volume.
resource nlpModelEnvStorage 'Microsoft.App/managedEnvironments/storages@2023-05-01' = {
  parent: env
  name: 'nlp-models'
  properties: {
    azureFile: {
      accountName: storageAccount.name
      accountKey: storageAccount.listKeys().keys[0].value
      shareName: nlpModelShareName
      accessMode: 'ReadWrite'
    }
  }
}

var registries = [{
  server: acrServer
  username: registryName
  passwordSecretRef: 'registry-password'
}]

var commonSecrets = [
  { name: 'triply-key-r',      value: triplyKeyR }
  { name: 'registry-password', value: registryPassword }
]

// env.properties.defaultDomain already contains the correct suffix for internal
// environments (e.g. ${name}-env.westeurope.internal.azurecontainerapps.io).
// Service FQDNs: {appname}.{defaultDomain}
var domain = 'internal.${env.properties.defaultDomain}'

var commonEnv = [
  { name: 'TRIPLY_ENDPOINT',     value: 'https://api.open-regels.triply.cc/' }
  { name: 'TRIPLY_URL',          value: 'https://open-regels.triply.cc/' }
  { name: 'TRIPLY_KEY_R',        secretRef: 'triply-key-r' }
  { name: 'TRIPLY_DATASET',      value: 'datasets/TNO/editor/sparql' }
  { name: 'INT_BACKEND_URL',     value: 'http://backend.${domain}' }
  { name: 'UNWRAP_BACKEND_URL',  value: 'http://unwrap-api.${domain}' }
  { name: 'NLP_BACKEND_URL',     value: 'http://nlp-api.${domain}' }
  { name: 'WRAP_UP_BACKEND_URL', value: 'http://wrap-up-api.${domain}' }
  { name: 'VERSION',              value: imageTag }
  { name: 'REPOSITORY_URL',        value: 'https://git.open-regels.nl/regels/editor'}
  { name: 'BRANCH',              value: 'main' }
]

var configJson = '{"triply_endpoint":"https://api.open-regels.triply.cc/","triply_url":"https://open-regels.triply.cc/","triply_key_r":"${triplyKeyR}","triply_dataset":"datasets/tno/editor/sparql","int_backend_url":"http://backend.${domain}","ext_backend_url":"http://backend.${domain}","unwrap_backend_url":"http://unwrap-api.${domain}","nlp_backend_url":"http://nlp-api.${domain}","wrap_up_backend_url":"http://wrap-up-api.${domain}"}'

// ── Internal services ─────────────────────────────────────────────────────────
resource unwrapApi 'Microsoft.App/containerApps@2023-05-01' = {
  name: 'unwrap-api'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${acrPullIdentity.id}': {} } }
  properties: {
    environmentId: env.id
    configuration: {
      registries: registries
      secrets: commonSecrets
      ingress: { external: false, targetPort: 5001, transport: 'http', allowInsecure: true }
    }
    template: {
      revisionSuffix: revSuffix
      containers: [{
        name: 'unwrap-api'
        image: '${acrServer}/interpretation-editor-unwrap-api:${imageTag}'
        env: commonEnv
        resources: { cpu: json('1'), memory: '2Gi' }
      }]
      scale: { minReplicas: 1, maxReplicas: 3 }
    }
  }
}

resource wrapUpApi 'Microsoft.App/containerApps@2023-05-01' = {
  name: 'wrap-up-api'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${acrPullIdentity.id}': {} } }
  properties: {
    environmentId: env.id
    configuration: {
      registries: registries
      secrets: commonSecrets
      ingress: { external: false, targetPort: 5002, transport: 'http', allowInsecure: true }
    }
    template: {
      revisionSuffix: revSuffix
      containers: [{
        name: 'wrap-up-api'
        image: '${acrServer}/interpretation-editor-wrap-up-api:${imageTag}'
        env: commonEnv
        resources: { cpu: json('1'), memory: '2Gi' }
      }]
      scale: { minReplicas: 1, maxReplicas: 3 }
    }
  }
}

resource nlpApi 'Microsoft.App/containerApps@2023-05-01' = {
  name: 'nlp-api'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${acrPullIdentity.id}': {} } }
  properties: {
    environmentId: env.id
    configuration: {
      registries: registries
      secrets: commonSecrets
      ingress: { external: false, targetPort: 8081, transport: 'http', allowInsecure: true }
    }
    template: {
      revisionSuffix: revSuffix
      volumes: [{
        name: 'model-vol'
        storageType: 'AzureFile'
        storageName: nlpModelEnvStorage.name
      }]
      containers: [{
        name: 'nlp-api'
        image: '${acrServer}/interpretation-editor-nlp-api:${imageTag}'
        // MODEL_PATH points app.py (AutoModel.from_pretrained) at the mounted share
        env: concat(commonEnv, [{ name: 'MODEL_PATH', value: '/mnt/models' }])
        resources: { cpu: json('4'), memory: '8Gi' }
        volumeMounts: [{ volumeName: 'model-vol', mountPath: '/mnt/models' }]
      }]
      scale: { minReplicas: 1, maxReplicas: 3 }
    }
  }
}

resource backend 'Microsoft.App/containerApps@2023-05-01' = {
  name: 'backend'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${acrPullIdentity.id}': {} } }
  properties: {
    environmentId: env.id
    configuration: {
      registries: registries
      secrets: commonSecrets
      ingress: { external: false, targetPort: 3000, transport: 'http', allowInsecure: true }
    }
    template: {
      revisionSuffix: revSuffix
      volumes: [{
        name: 'model-vol'
        storageType: 'AzureFile'
        storageName: nlpModelEnvStorage.name
      }]
      containers: [{
        name: 'backend'
        image: '${acrServer}/interpretation-editor-backend:${imageTag}'
        env: commonEnv
        resources: { cpu: json('2'), memory: '4Gi' }
        volumeMounts: [{ volumeName: 'model-vol', mountPath: '/mnt/models' }]
      }]
      scale: { minReplicas: 1, maxReplicas: 3 }
    }
  }
}

// ── Web (nginx sidecar + Quasar SSR) ─────────────────────────────────────────
resource web 'Microsoft.App/containerApps@2023-05-01' = {
  name: 'web'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${acrPullIdentity.id}': {} } }
  properties: {
    environmentId: env.id
    configuration: {
      registries: registries
      secrets: [
        { name: 'triply-key-r',      value: triplyKeyR }
        { name: 'registry-password', value: registryPassword }
        { name: 'app-config',        value: configJson }
      ]
      // external:true = reachable from outside the ACA env (within VNet), App Gateway routes here
      ingress: { external: true, targetPort: 80, transport: 'http', allowInsecure: true }
    }
    template: {
      revisionSuffix: revSuffix
      volumes: [{
        name: 'config-vol'
        storageType: 'Secret'
        secrets: [{ secretRef: 'app-config', path: 'config.json' }]
      }]
      containers: [
        {
          // nginx/aca.conf is baked into this image; ACA_DOMAIN is substituted at startup
          name: 'nginx'
          image: '${acrServer}/interpretation-editor-nginx:${imageTag}'
          env: [{ name: 'ACA_DOMAIN', value: '${domain}' }]
          resources: { cpu: json('1'), memory: '2Gi' }
        }
        {
          name: 'web'
          image: '${acrServer}/interpretation-editor-gui:${imageTag}'
          env: commonEnv
          volumeMounts: [{ volumeName: 'config-vol', mountPath: '/data' }]
          resources: { cpu: json('1'), memory: '2Gi' }
        }
      ]
      scale: { minReplicas: 1, maxReplicas: 3 }
    }
  }
  dependsOn: [backend, nlpApi, unwrapApi, wrapUpApi]
}

// ── Application Gateway ───────────────────────────────────────────────────────
resource appGwPip 'Microsoft.Network/publicIPAddresses@2023-05-01' = {
  name: '${name}-appgw-pip'
  location: location
  sku: { name: 'Standard' }
  properties: {
    publicIPAllocationMethod: 'Static'
  }
}

resource appGw 'Microsoft.Network/applicationGateways@2023-05-01' = {
  name: appGwName
  location: location
  properties: {
    sku: {
      name: 'Standard_v2'
      tier: 'Standard_v2'
      capacity: 2
    }
    // SSL is terminated here; traffic from App Gateway to ACA travels over HTTP internally.
    sslCertificates: [{
      name: 'appGwSslCert'
      properties: {
        data: sslCertificateData
        password: sslCertificatePassword
      }
    }]
    gatewayIPConfigurations: [{
      name: 'gwIpConfig'
      properties: {
        subnet: { id: '${vnet.id}/subnets/appgw-subnet' }
      }
    }]
    frontendIPConfigurations: [{
      name: 'frontendIp'
      properties: {
        publicIPAddress: { id: appGwPip.id }
      }
    }]
    frontendPorts: [
      { name: 'port80',  properties: { port: 80  } }
      { name: 'port443', properties: { port: 443 } }
    ]
    backendAddressPools: [{
      name: 'acaPool'
      properties: {
        // Route to the ACA environment's internal load balancer IP
        backendAddresses: [{ ipAddress: env.properties.staticIp }]
      }
    }]
    probes: [{
      name: 'acaProbe'
      properties: {
        protocol: 'Http'
        // Host header must match the Container App FQDN so ACA routes it correctly
        host: web.properties.configuration.ingress.fqdn
        path: '/'
        interval: 30
        timeout: 30
        unhealthyThreshold: 3
        pickHostNameFromBackendHttpSettings: false
        match: {}
      }
    }]
    backendHttpSettingsCollection: [{
      name: 'acaHttpSettings'
      properties: {
        port: 80
        protocol: 'Http'
        cookieBasedAffinity: 'Disabled'
        requestTimeout: 60
        pickHostNameFromBackendAddress: false
        // Override Host header so ACA's internal router recognises which app to serve
        hostName: web.properties.configuration.ingress.fqdn
        probe: { id: resourceId('Microsoft.Network/applicationGateways/probes', appGwName, 'acaProbe') }
      }
    }]
    // port 80  → permanent redirect to HTTPS
    // port 443 → TLS termination, forward to ACA over HTTP
    httpListeners: [
      {
        name: 'httpListener'
        properties: {
          frontendIPConfiguration: { id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', appGwName, 'frontendIp') }
          frontendPort: { id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', appGwName, 'port80') }
          protocol: 'Http'
        }
      }
      {
        name: 'httpsListener'
        properties: {
          frontendIPConfiguration: { id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', appGwName, 'frontendIp') }
          frontendPort: { id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', appGwName, 'port443') }
          protocol: 'Https'
          sslCertificate: { id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', appGwName, 'appGwSslCert') }
        }
      }
    ]
    redirectConfigurations: [{
      name: 'httpToHttps'
      properties: {
        redirectType: 'Permanent'
        targetListener: { id: resourceId('Microsoft.Network/applicationGateways/httpListeners', appGwName, 'httpsListener') }
        includePath: true
        includeQueryString: true
      }
    }]
    requestRoutingRules: [
      {
        name: 'httpRedirectRule'
        properties: {
          ruleType: 'Basic'
          priority: 100
          httpListener: { id: resourceId('Microsoft.Network/applicationGateways/httpListeners', appGwName, 'httpListener') }
          redirectConfiguration: { id: resourceId('Microsoft.Network/applicationGateways/redirectConfigurations', appGwName, 'httpToHttps') }
        }
      }
      {
        name: 'httpsRoutingRule'
        properties: {
          ruleType: 'Basic'
          priority: 200
          httpListener: { id: resourceId('Microsoft.Network/applicationGateways/httpListeners', appGwName, 'httpsListener') }
          backendAddressPool: { id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', appGwName, 'acaPool') }
          backendHttpSettings: { id: resourceId('Microsoft.Network/applicationGateways/backendHttpSettingsCollection', appGwName, 'acaHttpSettings') }
        }
      }
    ]
  }
  dependsOn: [web]
}

// ── DNS Zone ──────────────────────────────────────────────────────────────────
// Creates a public DNS zone for the domain. After deployment, delegate the zone
// by pointing your registrar's nameservers to the four NS records printed below.
resource dnsZone 'Microsoft.Network/dnsZones@2018-05-01' = {
  name: dnsZoneName
  location: 'global'
}

// Apex A record → Application Gateway public IP
resource apexRecord 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: dnsZone
  name: '@'
  properties: {
    TTL: 300
    ARecords: [{ ipv4Address: appGwPip.properties.ipAddress }]
  }
}

// www CNAME → apex domain
resource wwwRecord 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: dnsZone
  name: 'www'
  properties: {
    TTL: 300
    CNAMERecord: { cname: dnsZoneName }
  }
}

output webUrl string = 'https://${dnsZoneName}'
output appGwIp string = appGwPip.properties.ipAddress
output appGwFqdn string = appGwPip.properties.ipAddress
output nameServers array = dnsZone.properties.nameServers
