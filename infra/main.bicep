targetScope = 'subscription'

@description('Name for application')
param name string

@description('Resource group identifier')
param resourceGroupName string

@description('Azure region for all resources')
param location string = 'westeurope'

@description('Name of the resource group to create or use')
param resourceFullGroupName string = '${name}-${resourceGroupName}'

@description('Image tag to deploy — defaults to latest, pass a commit hash for versioned deploys')
param imageTag string = 'latest'

@description('TRIPLY_KEY_R secret — pass via CLI, never store in parameters file')
@secure()
param triplyKeyR string

@description('registry password')
@secure()
param registryPassword string

@description('Registry name')
@secure()
param registryName string

@description('DNS zone name — the domain to create (e.g. example.com). Must be a domain you own.')
param dnsZoneName string

@description('Base64-encoded PFX certificate for HTTPS termination on the Application Gateway.')
@secure()
param sslCertificateData string

@description('Password for the PFX certificate.')
@secure()
param sslCertificatePassword string

@description('Container App revision suffix. Defaults to the deployment timestamp so every deploy creates a new revision (forcing a fresh image pull). CI can pass a build id / commit sha.')
param revisionSuffix string = utcNow('yyyyMMddHHmmss')

var tags = { 'azd-env-name': name }

resource resourceGroup 'Microsoft.Resources/resourceGroups@2021-04-01' = {
  name: resourceFullGroupName
  location: location
  tags: tags
}

module resources 'resources.bicep' = {
  name: 'resources'
  scope: resourceGroup
  params: {
    location: location
    imageTag: imageTag
    triplyKeyR: triplyKeyR
    registryPassword: registryPassword
    registryName: registryName
    dnsZoneName: dnsZoneName
    sslCertificateData: sslCertificateData
    sslCertificatePassword: sslCertificatePassword
    revisionSuffix: revisionSuffix
  }
}

output webUrl string = resources.outputs.webUrl
output appGwIp string = resources.outputs.appGwIp
output appGwFqdn string = resources.outputs.appGwFqdn
output nameServers array = resources.outputs.nameServers
