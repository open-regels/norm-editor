#!/usr/bin/env bash
# Creates the Azure DNS zone and prints the nameservers to set at your registrar.
# Run this once before issue-cert.sh and deploy.sh.
#
# Usage:
#   RESOURCE_GROUP=myapp-rg DNS_ZONE_NAME=example.com ./scripts/bootstrap-dns.sh

set -euo pipefail

DNS_ZONE_NAME="${DNS_ZONE_NAME:?DNS_ZONE_NAME is required (e.g. example.com)}"
RESOURCE_GROUP="${RESOURCE_GROUP:?RESOURCE_GROUP is required}"
LOCATION="${LOCATION:-westeurope}"

# ── Check dependencies ────────────────────────────────────────────────────────
if ! command -v az &>/dev/null; then
  echo "Error: az CLI is not installed." >&2
  exit 1
fi

# ── Create resource group if it doesn't exist ─────────────────────────────────
if ! az group show --name "$RESOURCE_GROUP" &>/dev/null; then
  echo "Creating resource group '$RESOURCE_GROUP'..."
  az group create --name "$RESOURCE_GROUP" --location "$LOCATION" --output none
fi

# ── Create DNS zone if it doesn't exist ───────────────────────────────────────
if ! az network dns zone show --name "$DNS_ZONE_NAME" --resource-group "$RESOURCE_GROUP" &>/dev/null; then
  echo "Creating DNS zone '$DNS_ZONE_NAME'..."
  az network dns zone create \
    --name "$DNS_ZONE_NAME" \
    --resource-group "$RESOURCE_GROUP" \
    --output none
else
  echo "DNS zone '$DNS_ZONE_NAME' already exists."
fi

# ── Print nameservers ─────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════════════════════════"
echo "DNS zone created. Set these as NS records at your registrar:"
echo ""
az network dns zone show \
  --name "$DNS_ZONE_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query "nameServers" -o tsv
echo ""
echo "Then verify propagation with:"
echo "  dig NS ${DNS_ZONE_NAME} +short"
echo ""
echo "Once propagated, run:"
echo "  DOMAIN=${DNS_ZONE_NAME} EMAIL=you@example.com RESOURCE_GROUP=${RESOURCE_GROUP} \\"
echo "    ./scripts/issue-cert.sh"
echo "════════════════════════════════════════════════════════════"
