#!/usr/bin/env zsh
# Obtain or renew a Let's Encrypt certificate via a Docker container and export
# it as SSL_CERTIFICATE_DATA + SSL_CERTIFICATE_PASSWORD for use with deploy.sh.
#
# Prerequisites:
#   Docker running
#   az CLI logged in (az login)
#
# First-time usage:
#   DOMAIN=example.com EMAIL=you@example.com RESOURCE_GROUP=myapp-rg \
#     ./scripts/issue-cert.sh
#
# Renewal — re-run the same command. certbot skips issuance if the cert still
# has more than 30 days of validity left.
#
# Source directly into your shell so SSL_* vars are available for deploy.sh:
#   source <(DOMAIN=example.com EMAIL=you@example.com RESOURCE_GROUP=myapp-rg \
#     ./scripts/issue-cert.sh)

set -euo pipefail

# ── Configuration ─────────────────────────────────────────────────────────────
DOMAIN="${DOMAIN:?DOMAIN is required (e.g. example.com)}"
EMAIL="${EMAIL:?EMAIL is required}"
RESOURCE_GROUP="${RESOURCE_GROUP:?RESOURCE_GROUP is required}"
DNS_ZONE_NAME="${DNS_ZONE_NAME:-$DOMAIN}"
PFX_PASSWORD="${PFX_PASSWORD:-$(openssl rand -hex 16)}"
OUTPUT_DIR="${OUTPUT_DIR:-${PWD}/certs}"
CREDS_FILE="${OUTPUT_DIR}/.certbot-sp.env"
LETSENCRYPT_DIR="${OUTPUT_DIR}/letsencrypt"

mkdir -p "$OUTPUT_DIR" "$LETSENCRYPT_DIR"

# ── Check dependencies ────────────────────────────────────────────────────────
for cmd in docker az jq openssl; do
  if ! command -v "$cmd" &>/dev/null; then
    echo "Error: '$cmd' is not installed." >&2
    exit 1
  fi
done

# ── Service principal (created once, credentials cached) ─────────────────────
if [[ -z "${SP_CLIENT_ID:-}" ]]; then
  if [[ ! -f "$CREDS_FILE" ]]; then
    echo "No service principal found — creating one..."

    SUBSCRIPTION_ID=$(az account show --query id -o tsv)
    DNS_ZONE_SCOPE="/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Network/dnsZones/${DNS_ZONE_NAME}"

    SP=$(az ad sp create-for-rbac \
      --name "certbot-${DOMAIN//\./-}" \
      --output json)

    SP_CLIENT_ID=$(echo "$SP"     | jq -r .appId)
    SP_CLIENT_SECRET=$(echo "$SP" | jq -r .password)
    SP_TENANT_ID=$(echo "$SP"     | jq -r .tenant)

    echo "Granting DNS Zone Contributor to service principal..."
    az role assignment create \
      --assignee "$SP_CLIENT_ID" \
      --role "DNS Zone Contributor" \
      --scope "$DNS_ZONE_SCOPE" \
      --output none

    # Cache credentials for future runs
    cat > "$CREDS_FILE" <<EOF
SP_CLIENT_ID=${SP_CLIENT_ID}
SP_CLIENT_SECRET=${SP_CLIENT_SECRET}
SP_TENANT_ID=${SP_TENANT_ID}
SP_SUBSCRIPTION_ID=${SUBSCRIPTION_ID}
EOF
    chmod 600 "$CREDS_FILE"
    echo "Credentials saved to $CREDS_FILE"
  else
    echo "Loading cached service principal from $CREDS_FILE"
    source "$CREDS_FILE"
  fi
else
  : "${SP_CLIENT_SECRET:?SP_CLIENT_SECRET is required when SP_CLIENT_ID is set}"
  : "${SP_TENANT_ID:?SP_TENANT_ID is required when SP_CLIENT_ID is set}"
  SP_SUBSCRIPTION_ID="${SP_SUBSCRIPTION_ID:-$(az account show --query id -o tsv)}"
fi

# ── Build certbot image ───────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Building certbot image..."
docker build --quiet -t interpretation-editor-certbot "${SCRIPT_DIR}/../docker/certbot"

# ── Run certbot container ─────────────────────────────────────────────────────
# /letsencrypt is persisted across runs so certbot can renew without re-issuing.
# /output receives the PFX file.
echo "Running certbot container..."
docker run --rm \
  -v "${LETSENCRYPT_DIR}:/letsencrypt" \
  -v "${OUTPUT_DIR}:/output" \
  -e DOMAIN="$DOMAIN" \
  -e EMAIL="$EMAIL" \
  -e SP_CLIENT_ID="$SP_CLIENT_ID" \
  -e SP_CLIENT_SECRET="$SP_CLIENT_SECRET" \
  -e SP_TENANT_ID="$SP_TENANT_ID" \
  -e SP_SUBSCRIPTION_ID="$SP_SUBSCRIPTION_ID" \
  -e RESOURCE_GROUP="$RESOURCE_GROUP" \
  -e DNS_ZONE_NAME="$DNS_ZONE_NAME" \
  -e PFX_PASSWORD="$PFX_PASSWORD" \
  interpretation-editor-certbot

# ── Read PFX and export env vars ──────────────────────────────────────────────
PFX_FILE="${OUTPUT_DIR}/cert.pfx"

if [[ "$(uname)" == "Darwin" ]]; then
  B64=$(base64 -i "$PFX_FILE")
else
  B64=$(base64 -w 0 "$PFX_FILE")
fi

export SSL_CERTIFICATE_DATA="$B64"
export SSL_CERTIFICATE_PASSWORD="$PFX_PASSWORD"

echo ""
echo "SSL_CERTIFICATE_DATA and SSL_CERTIFICATE_PASSWORD are exported."
echo "Run deploy.sh now, or copy the values above."
