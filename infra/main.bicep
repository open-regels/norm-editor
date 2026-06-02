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
  }
}

output webUrl string = resources.outputs.webUrl
output appGwFqdn string = resources.outputs.appGwFqdn
