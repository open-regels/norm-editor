#!/usr/bin/env bash
# Obtain or renew a Let's Encrypt certificate via a Docker container and export
# it as SSL_CERTIFICATE_DATA + SSL_CERTIFICATE_PASSWORD for use with deploy.sh.
#
# Prerequisites:
#   Docker running
#   az CLI logged in (az login), unless SP_CLIENT_ID and SP_SUBSCRIPTION_ID are both set
#
# Authentication — certbot needs an identity with DNS Zone Contributor rights on the
# DNS zone. Use one of:
#   1. Service principal with a client secret:
#        SP_CLIENT_ID, SP_TENANT_ID, SP_CLIENT_SECRET
#   2. Service principal with a certificate (PEM file holding certificate and private key):
#        SP_CLIENT_ID, SP_TENANT_ID, SP_CERTIFICATE_PATH
#   3. Service principal with a federated (OIDC) token, e.g. a GitHub Actions ID token:
#        SP_CLIENT_ID, SP_TENANT_ID, SP_FEDERATED_TOKEN (or SP_FEDERATED_TOKEN_FILE)
#   4. None of the above: a dedicated service principal is created on the first run
#      (this needs a user login that may create app registrations) and its
#      credentials are cached in certs/.certbot-sp.env.
# SP_SUBSCRIPTION_ID defaults to the subscription of the current az login.
#
# PRINT_EXPORTS=0 keeps the certificate and its password out of the output (for
# CI, where the output is a shared log); read ${OUTPUT_DIR}/cert.pfx instead.
#
# First-time usage:
#   DOMAIN=example.com EMAIL=you@example.com RESOURCE_GROUP=myapp-rg \
#     ./scripts/issue-cert.sh
#
# With an existing service principal and an OIDC token in AZURE_ID_TOKEN
# (.github/workflows/renew-certificate.yml does this with a GitHub Actions token):
#   SP_CLIENT_ID=$AZURE_CLIENT_ID SP_TENANT_ID=$AZURE_TENANT_ID \
#   SP_SUBSCRIPTION_ID=$AZURE_SUBSCRIPTION_ID SP_FEDERATED_TOKEN=$AZURE_ID_TOKEN \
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
require() {
  for cmd in "$@"; do
    if ! command -v "$cmd" &>/dev/null; then
      echo "Error: '$cmd' is not installed." >&2
      exit 1
    fi
  done
}

require docker openssl

# ── Service principal ─────────────────────────────────────────────────────────
# AUTH_METHOD tells the certbot container which credential it receives:
# secret, certificate or federated.
if [[ -z "${SP_CLIENT_ID:-}" ]]; then
  # no service principal given: create one once and cache its credentials
  AUTH_METHOD=secret
  if [[ ! -f "$CREDS_FILE" ]]; then
    echo "No service principal found — creating one..."
    require az jq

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
    # written by this script on an earlier run, so there is no file to follow
    # shellcheck source=/dev/null
    source "$CREDS_FILE"
  fi
else
  # existing service principal: use whichever credential was provided
  : "${SP_TENANT_ID:?SP_TENANT_ID is required when SP_CLIENT_ID is set}"

  if [[ -n "${SP_CLIENT_SECRET:-}" ]]; then
    AUTH_METHOD=secret
  elif [[ -n "${SP_CERTIFICATE_PATH:-}" ]]; then
    AUTH_METHOD=certificate
    if [[ ! -r "$SP_CERTIFICATE_PATH" ]]; then
      echo "Error: SP_CERTIFICATE_PATH '$SP_CERTIFICATE_PATH' is not a readable file" >&2
      exit 1
    fi
    # passed on as content rather than mounted, so it also works with a remote Docker daemon (docker:dind)
    SP_CERTIFICATE_PEM="$(cat "$SP_CERTIFICATE_PATH")"
  elif [[ -n "${SP_FEDERATED_TOKEN:-}" || -n "${SP_FEDERATED_TOKEN_FILE:-}" ]]; then
    AUTH_METHOD=federated
    if [[ -z "${SP_FEDERATED_TOKEN:-}" ]]; then
      if [[ ! -r "$SP_FEDERATED_TOKEN_FILE" ]]; then
        echo "Error: SP_FEDERATED_TOKEN_FILE '$SP_FEDERATED_TOKEN_FILE' is not a readable file" >&2
        exit 1
      fi
      SP_FEDERATED_TOKEN="$(cat "$SP_FEDERATED_TOKEN_FILE")"
    fi
  else
    echo "Error: SP_CLIENT_ID is set, but no credential for it." >&2
    echo "  Set one of SP_CLIENT_SECRET, SP_CERTIFICATE_PATH, SP_FEDERATED_TOKEN or SP_FEDERATED_TOKEN_FILE." >&2
    exit 1
  fi

  if [[ -z "${SP_SUBSCRIPTION_ID:-}" ]]; then
    require az
    SP_SUBSCRIPTION_ID=$(az account show --query id -o tsv)
  fi
fi

echo "Using service principal ${SP_CLIENT_ID} (${AUTH_METHOD}) for the Azure DNS challenge"

# ── Build certbot image ───────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Building certbot image..."
docker build --quiet -t interpretation-editor-certbot "${SCRIPT_DIR}/../docker/certbot"

# ── Run certbot container ─────────────────────────────────────────────────────
# /letsencrypt is persisted across runs so certbot can renew without re-issuing.
# /output receives the PFX file.
# Secrets are passed as `-e NAME` without a value: Docker copies them from this
# script's environment, so they do not show up in the process list.
export SP_CLIENT_SECRET="${SP_CLIENT_SECRET:-}"
export SP_CERTIFICATE_PEM="${SP_CERTIFICATE_PEM:-}"
export SP_FEDERATED_TOKEN="${SP_FEDERATED_TOKEN:-}"
export PFX_PASSWORD

echo "Running certbot container..."
docker run --rm \
  -v "${LETSENCRYPT_DIR}:/letsencrypt" \
  -v "${OUTPUT_DIR}:/output" \
  -e DOMAIN="$DOMAIN" \
  -e EMAIL="$EMAIL" \
  -e AUTH_METHOD="$AUTH_METHOD" \
  -e SP_CLIENT_ID="$SP_CLIENT_ID" \
  -e SP_CLIENT_SECRET \
  -e SP_CERTIFICATE_PEM \
  -e SP_FEDERATED_TOKEN \
  -e SP_TENANT_ID="$SP_TENANT_ID" \
  -e SP_SUBSCRIPTION_ID="$SP_SUBSCRIPTION_ID" \
  -e RESOURCE_GROUP="$RESOURCE_GROUP" \
  -e DNS_ZONE_NAME="$DNS_ZONE_NAME" \
  -e PFX_PASSWORD \
  -e PRINT_EXPORTS="${PRINT_EXPORTS:-1}" \
  -e OUTPUT_UID="$(id -u)" \
  -e OUTPUT_GID="$(id -g)" \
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
