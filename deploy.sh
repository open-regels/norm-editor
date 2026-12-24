#!/usr/bin/env bash
set -euo pipefail

# ── Configuration (override via environment variables) ────────────────────────
APP_NAME="${APP_NAME:-regels}"
ENVIRONMENT="${ENVIRONMENT:-acceptance}"
RESOURCE_GROUP_SUFFIX="${RESOURCE_GROUP_SUFFIX:-rg}"
LOCATION="${LOCATION:-westeurope}"
TEMPLATE_FILE="${TEMPLATE_FILE:-infra/main.bicep}"
PARAMETERS_FILE="${PARAMETERS_FILE:-infra/main.parameters.json}"
WEB_APP_NAME="${WEB_APP_NAME:-web}"
# The full sha: that is how the workflow on acc tags the images.
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse HEAD)}"
DNS_ZONE_NAME="${DNS_ZONE_NAME:-}"
# Optional: force a specific Container App revision suffix (e.g. CI build id / commit sha).
# If unset, the bicep template defaults to the deploy timestamp, so every deploy still
# creates a new revision and pulls the newest image.
REVISION_SUFFIX="${REVISION_SUFFIX:-}"

OUTPUT_DIR="${OUTPUT_DIR:-${PWD}/certs}"


# ── Required secrets (no defaults) ───────────────────────────────────────────
if [[ -z "${TRIPLY_KEY_R:-}" ]]; then
  echo "Error: TRIPLY_KEY_R is not set"
  exit 1
fi

if [[ -z "${REGISTRY_PASSWORD:-}" ]]; then
  echo "Error: REGISTRY_PASSWORD is not set"
  exit 1
fi

if [[ -z "${REGISTRY_NAME:-}" ]]; then
  echo "Error: REGISTRY_NAME is not set"
  exit 1
fi

if [[ -z "${SSL_CERTIFICATE_DATA:-}" ]]; then
  echo "Error: SSL_CERTIFICATE_DATA is not set (base64-encoded PFX)"
  echo "  openssl pkcs12 -export -in fullchain.pem -inkey privkey.pem -out cert.pfx -password pass:yourpassword"
  echo "  export SSL_CERTIFICATE_DATA=\$(base64 -i cert.pfx)   # macOS"
  echo "  export SSL_CERTIFICATE_DATA=\$(base64 -w 0 cert.pfx) # Linux"
  exit 1
fi

if [[ -z "${SSL_CERTIFICATE_PASSWORD:-}" ]]; then
  echo "Error: SSL_CERTIFICATE_PASSWORD is not set"
  exit 1
fi

# ── Deploy ────────────────────────────────────────────────────────────────────
echo "Deploying '$APP_NAME' to '$ENVIRONMENT' in '$LOCATION' (image tag: $IMAGE_TAG)..."

EXTRA_PARAMS=()
[[ -n "$DNS_ZONE_NAME" ]] && EXTRA_PARAMS+=("dnsZoneName=$DNS_ZONE_NAME")
[[ -n "$REVISION_SUFFIX" ]] && EXTRA_PARAMS+=("revisionSuffix=$REVISION_SUFFIX")

DEPLOY_OUTPUT=$(az deployment sub create \
  --location "$LOCATION" \
  --template-file "$TEMPLATE_FILE" \
  --parameters \
    name="$APP_NAME" \
    environment="$ENVIRONMENT" \
    imageTag="$IMAGE_TAG" \
    triplyKeyR="$TRIPLY_KEY_R" \
    registryPassword="$REGISTRY_PASSWORD" \
    registryName="$REGISTRY_NAME" \
    sslCertificateData="$SSL_CERTIFICATE_DATA" \
    sslCertificatePassword="$SSL_CERTIFICATE_PASSWORD" \
    ${EXTRA_PARAMS[@]+"${EXTRA_PARAMS[@]}"} \
  --query "properties.outputs" -o json)

echo ""
echo "Application Gateway public IP:"
echo "$DEPLOY_OUTPUT" | jq -r '.appGwIp.value'

echo ""
echo "Web URL:"
echo "$DEPLOY_OUTPUT" | jq -r '.webUrl.value'

echo ""
echo "DNS nameservers (point your registrar's NS records to these):"
echo "$DEPLOY_OUTPUT" | jq -r '.nameServers.value[]'
