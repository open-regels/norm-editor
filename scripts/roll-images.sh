#!/usr/bin/env bash
set -euo pipefail

# roll-images.sh — point every Container App in one environment at the images
# built for one commit, and wait until each new revision is healthy.
#
# This is the deploy the GitHub workflows run (.github/workflows/ci.yml and
# deploy-production.yml).
# It changes images and nothing else: secrets, ingress, the App Gateway and its
# certificate stay as ./deploy.sh last left them. That is why a routine release
# needs no SSL certificate, Triply key or registry password, and why a change to
# infra/ still goes through ./deploy.sh.
#
# Usage:
#   scripts/roll-images.sh [--dry-run] <resource-group> <image-tag>
#
#   scripts/roll-images.sh regels-acceptance-rg 3f9c21e...   # full commit sha
#
# Environment:
#   REGISTRY_NAME     ACR holding the images         (default: dcr2regelc1427)
#   REVISION_SUFFIX   suffix for the new revisions   (default: r<tag:0:7>-<UTC timestamp>)
#                     unique per app per run; ACA refuses a suffix it has seen
#   WAIT_SECONDS      how long to wait for each revision to turn healthy (default: 600)
#   SWITCH_SECONDS    how long the app may then keep naming its old revision (default: 120)
#   SUBSCRIPTION      subscription id holding the resource group (default: the current az one)
#
# Each app is PATCHed through ARM with its own template read back and only the
# image tags, VERSION and revisionSuffix changed. `az containerapp update --image`
# is not used because it changes one container per call: the `web` app runs two
# (nginx + gui), so that would roll it twice, the first time into a revision
# pairing a new nginx with the old gui.

REGISTRY_NAME="${REGISTRY_NAME:-dcr2regelc1427}"
WAIT_SECONDS="${WAIT_SECONDS:-600}"
SWITCH_SECONDS="${SWITCH_SECONDS:-120}"
API_VERSION="2024-03-01"

# Backends first and web last, the same order infra/resources.bicep's dependsOn
# gives a full deploy: the page should not go live ahead of the APIs it calls.
APPS=(backend nlp-api rdf-api web)

# Container name (inside its app) -> image repository. The web app's `web`
# container runs the gui image.
repo_for() {
  case "$1" in
    web) echo "interpretation-editor-gui" ;;
    nginx|backend|nlp-api|rdf-api) echo "interpretation-editor-$1" ;;
    *) return 1 ;;
  esac
}
ALL_REPOS=(backend gui nlp-api rdf-api nginx)

usage() {
  sed -n '/^# Usage:/,/^$/s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
  exit "${1:-1}"
}

DRY_RUN=0
args=()
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage 0 ;;
    -*) echo "Unknown option: $arg" >&2; usage ;;
    *) args+=("$arg") ;;
  esac
done
[[ ${#args[@]} -eq 2 ]] || usage
RESOURCE_GROUP="${args[0]}"
TAG="${args[1]}"

SUFFIX="${REVISION_SUFFIX:-r${TAG:0:7}-$(date -u +%Y%m%d%H%M%S)}"
SUFFIX="$(printf '%s' "$SUFFIX" | tr '[:upper:]' '[:lower:]')"
if ! [[ "$SUFFIX" =~ ^[a-z][a-z0-9-]*[a-z0-9]$ ]]; then
  echo "Error: revision suffix '$SUFFIX' must start with a letter and hold only a-z, 0-9 and '-'" >&2
  exit 1
fi

for cmd in az jq; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Error: $cmd not found" >&2; exit 1; }
done

# On Windows jq ends its lines with \r\n. That \r would become part of a container name.
jq() { command jq "$@" | tr -d '\r'; }

# ── Every image must exist before anything moves ─────────────────────────────
# Otherwise the first apps roll and a later one fails to pull, leaving the
# environment split across two commits.
echo "==> Checking $REGISTRY_NAME holds all images at $TAG"
missing=0
for name in "${ALL_REPOS[@]}"; do
  repo="interpretation-editor-$name"
  if az acr manifest show-metadata --registry "$REGISTRY_NAME" --name "$repo:$TAG" --query digest -o tsv >/dev/null 2>&1; then
    echo "    ✅ $repo:$TAG"
  else
    echo "    ❌ $repo:$TAG not found"
    missing=1
  fi
done
if [[ "$missing" == 1 ]]; then
  echo "Error: images missing for $TAG; build them first (the acceptance workflow does)" >&2
  exit 1
fi

sub="${SUBSCRIPTION:-$(az account show --query id -o tsv)}"
body_dir=$(mktemp -d)
trap 'rm -rf "$body_dir"' EXIT

echo "==> Rolling $RESOURCE_GROUP to $TAG (revision suffix: $SUFFIX)"
for app in "${APPS[@]}"; do
  url="https://management.azure.com/subscriptions/$sub/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.App/containerApps/$app?api-version=$API_VERSION"
  current=$(az rest --method get --url "$url")

  # Fail on a container this script does not know rather than leave it on the
  # old image: a new sidecar in resources.bicep has to be added to repo_for.
  for c in $(printf '%s' "$current" | jq -r '.properties.template.containers[].name'); do
    repo_for "$c" >/dev/null || { echo "Error: $app has a container '$c' with no known image" >&2; exit 1; }
  done

  # Registry and repository are kept from the running image; only the tag moves.
  # VERSION mirrors what ./deploy.sh sets from imageTag, where the container has it.
  printf '%s' "$current" | jq --arg tag "$TAG" --arg suffix "$SUFFIX" '
    { properties: { template: (
        .properties.template
        | .revisionSuffix = $suffix
        | .containers |= map(
            .image = ((.image | sub(":[^:/]+$"; "")) + ":" + $tag)
            | if .env then .env |= map(if .name == "VERSION" then .value = $tag else . end) else . end
          )
      ) } }' > "$body_dir/$app.json"

  echo "--> $app: $(jq -r '[.properties.template.containers[] | "\(.name)=\(.image | sub("^[^/]+/"; ""))"] | join(", ")' "$body_dir/$app.json")"
  if [[ "$DRY_RUN" == 1 ]]; then
    echo "[dry-run] az rest --method patch --url ${url%%\?*} --body @$app.json"
    continue
  fi
  az rest --method patch --url "$url" --body "@$body_dir/$app.json" --output none

  # The app itself reports Succeeded as soon as the PATCH is accepted; the
  # revision is what has to come up. It is named <app>--<suffix>.
  revision="$app--$SUFFIX"
  rev_url="https://management.azure.com/subscriptions/$sub/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.App/containerApps/$app/revisions/$revision?api-version=$API_VERSION"
  deadline=$(( $(date +%s) + WAIT_SECONDS ))
  while :; do
    rev=$(az rest --method get --url "$rev_url" 2>/dev/null || echo '{}')
    provisioning=$(printf '%s' "$rev" | jq -r '.properties.provisioningState // "pending"')
    health=$(printf '%s' "$rev" | jq -r '.properties.healthState // "pending"')
    running=$(printf '%s' "$rev" | jq -r '.properties.runningState // "pending"')
    # healthState is None for a revision without probes; then Running decides.
    # Unhealthy is not treated as final: it shows while a slow container is
    # still starting, and the deadline below catches one that never recovers.
    if [[ "$provisioning" == "Provisioned" ]] &&
       [[ "$health" == "Healthy" || ( "$health" == "None" && "$running" == Running* ) ]]; then
      echo "    ✅ $revision healthy ($running)"
      break
    fi
    if [[ "$provisioning" == "Failed" ]]; then
      echo "    ❌ $revision failed to provision: health=$health running=$running" >&2
      exit 1
    fi
    if (( $(date +%s) >= deadline )); then
      echo "    ❌ $revision not healthy after ${WAIT_SECONDS}s: provisioning=$provisioning health=$health running=$running" >&2
      exit 1
    fi
    echo "    … $revision: provisioning=$provisioning health=$health running=$running"
    sleep 15
  done

  # Single revision mode moves traffic once the new revision is ready. Confirm it
  # did, so a revision that came up but is not serving does not pass. The app can
  # name the old revision for a moment after the new one turns healthy, so ask
  # until it has switched.
  deadline=$(( $(date +%s) + SWITCH_SECONDS ))
  while :; do
    serving=$(az rest --method get --url "$url" --query "properties.latestReadyRevisionName" -o tsv) || serving="an unknown revision (az failed)"
    [[ "$serving" == "$revision" ]] && break
    if (( $(date +%s) >= deadline )); then
      echo "    ❌ $app is still serving $serving after ${SWITCH_SECONDS}s, expected $revision" >&2
      exit 1
    fi
    echo "    … $app still names $serving as the serving revision"
    sleep 5
  done
done

echo "Done: every app in $RESOURCE_GROUP runs $TAG."
