#!/usr/bin/env bash
set -euo pipefail

# ── Configuration (override via environment variables) ────────────────────────
APP_NAME="${APP_NAME:-regels-production}"
RESOURCE_GROUP_SUFFIX="${RESOURCE_GROUP_SUFFIX:-rg}"
RESOURCE_GROUP="${RESOURCE_GROUP:-${APP_NAME}-${RESOURCE_GROUP_SUFFIX}}"
LOCATION="${LOCATION:-westeurope}"
TEMPLATE_FILE="${TEMPLATE_FILE:-infra/main.bicep}"
PARAMETERS_FILE="${PARAMETERS_FILE:-infra/main.parameters.json}"
WEB_APP_NAME="${WEB_APP_NAME:-web}"
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short HEAD)}"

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

# ── Deploy ────────────────────────────────────────────────────────────────────
echo "Deploying '$APP_NAME' to '$RESOURCE_GROUP' in '$LOCATION' (image tag: $IMAGE_TAG)..."

az deployment sub create \
  --location "$LOCATION" \
  --template-file "$TEMPLATE_FILE" \
  --parameters "$PARAMETERS_FILE" \
  --parameters \
    imageTag="$IMAGE_TAG" \
    triplyKeyR="$TRIPLY_KEY_R" \
    registryPassword="$REGISTRY_PASSWORD" \
    registryName="$REGISTRY_NAME"

echo ""
echo "Application Gateway public IP:"
az network public-ip show \
  --name regelc-appgw-pip \
  --resource-group "$RESOURCE_GROUP" \
  --query "ipAddress" -o tsv
