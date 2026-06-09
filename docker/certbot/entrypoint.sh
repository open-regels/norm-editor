#!/bin/sh
set -e

# ── Validate required env vars ────────────────────────────────────────────────
for var in DOMAIN EMAIL SP_CLIENT_ID SP_CLIENT_SECRET SP_TENANT_ID SP_SUBSCRIPTION_ID RESOURCE_GROUP PFX_PASSWORD; do
  eval val=\$$var
  if [ -z "$val" ]; then
    echo "Error: $var is required" >&2
    exit 1
  fi
done

DNS_ZONE_NAME="${DNS_ZONE_NAME:-$DOMAIN}"
DNS_ZONE_ID="/subscriptions/${SP_SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Network/dnsZones/${DNS_ZONE_NAME}"

# ── Write Azure credentials for certbot-dns-azure ────────────────────────────
mkdir -p /etc/certbot
cat > /etc/certbot/azure.ini <<EOF
dns_azure_sp_client_id     = ${SP_CLIENT_ID}
dns_azure_sp_client_secret = ${SP_CLIENT_SECRET}
dns_azure_tenant_id        = ${SP_TENANT_ID}
dns_azure_subscription_id  = ${SP_SUBSCRIPTION_ID}
dns_azure_resource_group   = ${RESOURCE_GROUP}
dns_azure_zone1            = ${DNS_ZONE_NAME}:${DNS_ZONE_ID}
EOF
chmod 600 /etc/certbot/azure.ini

# ── Obtain / renew certificate ────────────────────────────────────────────────
# /letsencrypt is mounted as a volume so certs persist between runs.
# certbot skips issuance if the cert is still valid for more than 30 days.
echo "Running certbot (DNS-01 challenge via Azure DNS)..."
certbot certonly \
  --authenticator dns-azure \
  --dns-azure-credentials /etc/certbot/azure.ini \
  --dns-azure-propagation-seconds 180 \
  --config-dir  /letsencrypt \
  --work-dir    /tmp/certbot/work \
  --logs-dir    /tmp/certbot/logs \
  --email       "$EMAIL" \
  --agree-tos \
  --non-interactive \
  -d "$DOMAIN" \
  -d "www.${DOMAIN}"

# ── Export PEM → PFX ─────────────────────────────────────────────────────────
CERT_DIR="/letsencrypt/live/${DOMAIN}"

echo "Exporting to PFX..."
openssl pkcs12 -export \
  -in    "${CERT_DIR}/fullchain.pem" \
  -inkey "${CERT_DIR}/privkey.pem" \
  -out   /output/cert.pfx \
  -password "pass:${PFX_PASSWORD}"

# ── Print env vars ready for deploy.sh ───────────────────────────────────────
B64=$(base64 -w 0 /output/cert.pfx 2>/dev/null || base64 /output/cert.pfx)

echo ""
echo "════════════════════════════════════════════════════════════"
echo "Certificate written to /output/cert.pfx"
echo ""
echo "Set these before running deploy.sh:"
echo ""
echo "export SSL_CERTIFICATE_DATA='${B64}'"
echo "export SSL_CERTIFICATE_PASSWORD='${PFX_PASSWORD}'"
echo "════════════════════════════════════════════════════════════"
