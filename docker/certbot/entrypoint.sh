#!/bin/sh
set -e

require() {
  for var in "$@"; do
    eval "val=\$$var"
    if [ -z "$val" ]; then
      echo "Error: $var is required" >&2
      exit 1
    fi
  done
}

# ── Validate required env vars ────────────────────────────────────────────────
require DOMAIN EMAIL SP_CLIENT_ID SP_TENANT_ID SP_SUBSCRIPTION_ID RESOURCE_GROUP PFX_PASSWORD

AUTH_METHOD="${AUTH_METHOD:-secret}"
DNS_ZONE_NAME="${DNS_ZONE_NAME:-$DOMAIN}"
DNS_ZONE_ID="/subscriptions/${SP_SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Network/dnsZones/${DNS_ZONE_NAME}"

# ── Write Azure credentials for certbot-dns-azure ────────────────────────────
# AUTH_METHOD decides which credential of the service principal is used:
#   secret       SP_CLIENT_SECRET
#   certificate  SP_CERTIFICATE_PEM (certificate and private key)
#   federated    SP_FEDERATED_TOKEN (OIDC token, used through workload identity)
mkdir -p /etc/certbot
umask 077

case "$AUTH_METHOD" in
  secret)
    require SP_CLIENT_SECRET
    CREDENTIALS="dns_azure_sp_client_id     = ${SP_CLIENT_ID}
dns_azure_sp_client_secret = ${SP_CLIENT_SECRET}"
    ;;
  certificate)
    require SP_CERTIFICATE_PEM
    printf '%s\n' "$SP_CERTIFICATE_PEM" > /etc/certbot/sp-certificate.pem
    CREDENTIALS="dns_azure_sp_client_id        = ${SP_CLIENT_ID}
dns_azure_sp_certificate_path = /etc/certbot/sp-certificate.pem"
    ;;
  federated)
    # the Azure SDK's workload identity credential reads the client id and token file from the environment
    require SP_FEDERATED_TOKEN
    printf '%s' "$SP_FEDERATED_TOKEN" > /etc/certbot/federated-token
    export AZURE_CLIENT_ID="$SP_CLIENT_ID"
    export AZURE_TENANT_ID="$SP_TENANT_ID"
    export AZURE_FEDERATED_TOKEN_FILE=/etc/certbot/federated-token
    CREDENTIALS="dns_azure_use_workload_identity_credentials = true"
    ;;
  *)
    echo "Error: unknown AUTH_METHOD '$AUTH_METHOD' (use secret, certificate or federated)" >&2
    exit 1
    ;;
esac

cat > /etc/certbot/azure.ini <<EOF
${CREDENTIALS}
dns_azure_tenant_id        = ${SP_TENANT_ID}
dns_azure_subscription_id  = ${SP_SUBSCRIPTION_ID}
dns_azure_resource_group   = ${RESOURCE_GROUP}
dns_azure_zone1            = ${DNS_ZONE_NAME}:${DNS_ZONE_ID}
EOF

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

# ── Hand the files back to the caller ───────────────────────────────────────
# Written as root with umask 077, so on a Linux host (a CI runner) the caller
# could neither read the PFX nor delete the certbot state afterwards. Docker
# Desktop remaps ownership, which is why this never shows on a Mac.
if [ -n "${OUTPUT_UID:-}" ]; then
  chown -R "${OUTPUT_UID}:${OUTPUT_GID:-$OUTPUT_UID}" /output/cert.pfx /letsencrypt
fi

# ── Print env vars ready for deploy.sh ───────────────────────────────────────
# PRINT_EXPORTS=0 skips this: in CI the output is a log that others can read,
# and these two lines are the certificate and the password that opens it. The
# caller reads /output/cert.pfx instead.
if [ "${PRINT_EXPORTS:-1}" != 1 ]; then
  echo "Certificate written to /output/cert.pfx"
  exit 0
fi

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
