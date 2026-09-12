@description('registry location')
param location string

@description('registry name across environments')
param registryName string

@description('Determine whether to create a new storage account or use an existing one.')
@allowed([
  'new'
  'existing'
])
param newOrExisting string
// ACA revision suffix must be lowercase, start with a letter, and be unique per
// deploy. Prefix with 'r' so a numeric timestamp/sha is always valid.
// ── Managed identity ─────────────────────────────────────────────────────────
resource acrPullIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'regelc-acr-pull'
  location: location
}

// ── Container registry ───────────────────────────────────────────────────────
resource newAcr 'Microsoft.ContainerRegistry/registries@2021-08-01-preview' = if (newOrExisting == 'new') {
  name: registryName
  location: location
  sku: { name: 'Standard' }
  properties: {
    adminUserEnabled: true
    anonymousPullEnabled: true
    dataEndpointEnabled: false
    encryption: { status: 'disabled' }
    networkRuleBypassOptions: 'AzureServices'
    publicNetworkAccess: 'Enabled'
    zoneRedundancy: 'Disabled'
    policies: {
      exportPolicy:    { status: 'enabled' }
      quarantinePolicy: { status: 'disabled' }
      retentionPolicy:  { status: 'disabled' }
      trustPolicy:      { status: 'disabled' }
    }
  }
}

resource existingAcr  'Microsoft.ContainerRegistry/registries@2021-08-01-preview' existing = if (newOrExisting == 'existing') {
  name: registryName
}

resource acrPullRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (newOrExisting == 'existing') {
  name: guid(newAcr.id, acrPullIdentity.id, 'acrpull')
  scope: newAcr
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '7f951dda-4ed3-4680-a7ca-43fe172d538d')
    principalId: acrPullIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource acrPullRoleExisting 'Microsoft.Authorization/roleAssignments@2022-04-01' existing = if (newOrExisting == 'existing') {
  name: guid(existingAcr.id, acrPullIdentity.id, 'acrpull')
  scope: existingAcr
}

output acrPullRole object = !empty(acrPullRoleExisting) ? acrPullRoleExisting : acrPullRole
output acrPullIdentity object = acrPullIdentity
