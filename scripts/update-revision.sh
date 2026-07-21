#!/usr/bin/env bash
set -euo pipefail

# update-revision.sh — force a new Azure Container Apps revision for one or more
# containers so they re-pull their image, without a full ./deploy.sh bicep run.
#
# ACA only re-pulls an image when the container template changes (see README
# "Forcing a new revision"); pushing a new build under the same tag does nothing
# until a revision with a fresh revisionSuffix is created. This script does
# exactly that, per app, via `az containerapp update --revision-suffix`.
#
# Usage:
#   scripts/update-revision.sh [--build] [--dry-run] <target> [target ...]
#
# Targets — component names (as in versions.json) or Container App names:
#   backend | nlp-api | unwrap-api | wrap-up-api    app of the same name
#   gui | nginx | web                               the "web" app (runs both)
#   all                                             every app
#
# Options:
#   --build     build & push the target images first (./build_for_amd64.sh)
#   --dry-run   print the az commands without running them
#
# Environment (same conventions as deploy.sh):
#   APP_NAME          resource group prefix         (default: regels-production)
#   RESOURCE_GROUP    full resource group name      (default: $APP_NAME-rg)
#   REVISION_SUFFIX   explicit suffix, unique per app per run
#                     (default: UTC timestamp; lowercased, prefixed with "r")

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

APP_NAME="${APP_NAME:-regels-production}"
RESOURCE_GROUP="${RESOURCE_GROUP:-${APP_NAME}-rg}"
SUFFIX="r$(printf '%s' "${REVISION_SUFFIX:-$(date -u +%Y%m%d%H%M%S)}" | tr '[:upper:]' '[:lower:]')"

ALL_APPS=(backend nlp-api unwrap-api wrap-up-api web)

usage() {
  sed -n '/^# Usage:/,/^$/s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
  exit "${1:-1}"
}

# component/app name -> Container App name (see infra/resources.bicep)
app_for() {
  case "$1" in
    gui|nginx|web) echo "web" ;;
    backend|nlp-api|unwrap-api|wrap-up-api) echo "$1" ;;
    *) return 1 ;;
  esac
}

# component/app name -> image(s) to build for --build (build_for_amd64.sh names)
images_for() {
  case "$1" in
    web) echo "gui nginx" ;;
    all) echo "backend gui nlp-api unwrap-api wrap-up-api nginx" ;;
    *) echo "$1" ;;
  esac
}

BUILD=0
DRY_RUN=0
targets=()
for arg in "$@"; do
  case "$arg" in
    --build) BUILD=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage 0 ;;
    -*) echo "Unknown option: $arg" >&2; usage ;;
    *) targets+=("$arg") ;;
  esac
done
[[ ${#targets[@]} -eq 0 ]] && usage

# resolve targets -> unique app + image lists (order-preserving)
apps=()
images=()
for t in "${targets[@]}"; do
  if [[ "$t" == "all" ]]; then
    resolved=("${ALL_APPS[@]}")
  else
    app=$(app_for "$t") || { echo "Unknown target: $t (see --help)" >&2; exit 1; }
    resolved=("$app")
  fi
  for app in "${resolved[@]}"; do
    case " ${apps[*]-} " in *" $app "*) ;; *) apps+=("$app") ;; esac
  done
  for img in $(images_for "$t"); do
    case " ${images[*]-} " in *" $img "*) ;; *) images+=("$img") ;; esac
  done
done

command -v az >/dev/null 2>&1 || { echo "Error: az CLI not found" >&2; exit 1; }

run() {
  if [[ "$DRY_RUN" == 1 ]]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

if [[ "$BUILD" == 1 ]]; then
  echo "==> Building & pushing image(s): ${images[*]}"
  run "$ROOT/build_for_amd64.sh" "${images[@]}"
fi

echo "==> New revision suffix: $SUFFIX (resource group: $RESOURCE_GROUP)"
for app in "${apps[@]}"; do
  echo "==> Updating revision of '$app'"
  run az containerapp update \
    --name "$app" \
    --resource-group "$RESOURCE_GROUP" \
    --revision-suffix "$SUFFIX" \
    --query "properties.latestRevisionName" -o tsv
done

echo "Done. New revisions are provisioning; check status with:"
echo "  az containerapp revision list -n <app> -g $RESOURCE_GROUP -o table"
