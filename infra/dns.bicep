@description('DNS zone name — the domain to create (e.g. example.com). Must be a domain you own.')
param dnsZoneName string

@description('environment')
param environment string

@description('App gateway IP')
param publicIp string

// ── DNS Zone ──────────────────────────────────────────────────────────────────
// Creates a public DNS zone for the domain. After deployment, delegate the zone
// by pointing your registrar's nameservers to the four NS records printed below.
resource dnsZone 'Microsoft.Network/dnsZones@2018-05-01' = {
  name: dnsZoneName
  location: 'global'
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

// Apex A record → Application Gateway public IP
resource apexRecord 'Microsoft.Network/dnsZones/A@2018-05-01' = if (environment == 'production' ) {
  parent: dnsZone
  name: '@'
  properties: {
    TTL: 300
    ARecords: [{ ipv4Address: publicIp }]
  }
}

// www CNAME → apex domain
resource apexRecordAcc 'Microsoft.Network/dnsZones/A@2018-05-01' = if (environment != 'production' ) {
  parent: dnsZone
  name: 'acc'
  properties: {
    TTL: 300
    ARecords: [{ ipv4Address: publicIp }]
  }
}
output dnsZone string = dnsZone.id
output webUrl string = (environment == 'production') ? 'https://${dnsZoneName}' : 'https://acc.${dnsZoneName}'
output nameServers array = dnsZone.properties.nameServers
