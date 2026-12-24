#!/bin/sh
# pip-compile.sh — compile the hashed requirements of one directory.
#
# Ported from open-regels/cprmv 71fb758.
#
# Runs pip-compile in the Python image the Dockerfiles build on, so that Linux,
# Git Bash on Windows and macOS all write the same files. Needs Docker only.
#
# Usage:
#   scripts/pip-compile.sh <dir> [options] [-- extra pip-compile args]
#
#   scripts/pip-compile.sh rdf_api

set -eu

PIP_TOOLS_VERSION=7.7.0

usage() {
  cat <<'EOT'
Usage: scripts/pip-compile.sh <dir> [options] [-- extra pip-compile args]

<dir> is a directory of this repository: rdf_api, nlp_api/API_NLP or contracts.
With a pyproject.toml it gets requirements.txt and requirements-dev.txt; with a
requirements.in it gets requirements.txt.

Without options, existing pinned versions are kept and only missing or
changed entries are resolved.

Options:
  -u, --upgrade           Upgrade all dependencies to their latest allowed version
  -P, --upgrade-package P Upgrade only package P (repeatable)
  -h, --help              Show this help

Examples:
  scripts/pip-compile.sh rdf_api                       # refresh, keep current pins
  scripts/pip-compile.sh rdf_api --upgrade             # upgrade everything
  scripts/pip-compile.sh rdf_api -P rdflib -P pytz     # upgrade just these packages
EOT
}

case "${1-}" in
  -h | --help)
    usage
    exit 0
    ;;
  '' | -*)
    usage >&2
    exit 2
    ;;
esac
dir=$1
shift

# Turn the arguments into pip-compile's. Each pass takes one from the front of
# the positional parameters and appends its translation at the back.
left=$#
while [ "$left" -gt 0 ]; do
  arg=$1
  shift
  left=$((left - 1))
  case "$arg" in
    -u | --upgrade) set -- "$@" --upgrade ;;
    -P | --upgrade-package)
      if [ "$left" -eq 0 ]; then
        echo "Error: $arg requires a package name" >&2
        exit 2
      fi
      package=$1
      shift
      left=$((left - 1))
      set -- "$@" --upgrade-package "$package"
      ;;
    --upgrade-package=*) set -- "$@" "$arg" ;;
    -h | --help)
      usage
      exit 0
      ;;
    --)
      while [ "$left" -gt 0 ]; do
        set -- "$@" "$1"
        shift
        left=$((left - 1))
      done
      ;;
    *)
      echo "Error: unknown option '$arg'" >&2
      usage >&2
      exit 2
      ;;
  esac
done

# pwd -W gives Git Bash's Windows form of a path, which Docker needs there.
root=$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))
if [ ! -f "$root/$dir/pyproject.toml" ] && [ ! -f "$root/$dir/requirements.in" ]; then
  echo "Error: no pyproject.toml or requirements.in in $root/$dir" >&2
  exit 2
fi

# The image, with its digest, is the one rdf_api is built on.
image=$(sed -n 's/^FROM \(python:[^ ]*\).*/\1/p' "$root/rdf_api/Dockerfile")
if [ -z "$image" ]; then
  echo "Error: no 'FROM python:' line in rdf_api/Dockerfile" >&2
  exit 1
fi

# Never add --uploaded-prior-to to the pip-compile commands (or pass it after
# "--"): pip-compile writes it into the header of the files, and Renovate's
# pip-compile manager rejects the unknown header option and stops maintaining
# them. For a cooldown, set the environment variable PIP_UPLOADED_PRIOR_TO=P14D;
# pip applies it and pip-compile does not record it.

# --no-config: pip-compile would also read options from .pip-tools.toml or
# [tool.pip-tools] in <dir>. requirements-review refuses both.

# linux/amd64 also on an arm64 machine: the files are compiled for what runs them.
# --user: the files belong to the caller, not to root. MSYS_NO_PATHCONV stops
# Git Bash from rewriting the container's paths.
# shellcheck disable=SC2016 # the single-quoted script is expanded in the container
MSYS_NO_PATHCONV=1 docker run --rm -i --platform linux/amd64 \
  --user "$(id -u):$(id -g)" \
  -v "$root/$dir:/work" -w /work \
  -e HOME=/tmp \
  -e PIP_DISABLE_PIP_VERSION_CHECK=1 \
  -e PIP_UPLOADED_PRIOR_TO \
  -e PIP_TOOLS_VERSION="$PIP_TOOLS_VERSION" \
  "$image" sh -c '
    set -eu
    python -m venv /tmp/venv
    /tmp/venv/bin/pip install --quiet "pip-tools==$PIP_TOOLS_VERSION"

    compile() {
      echo "pip-compile $*"
      /tmp/venv/bin/pip-compile --no-config --quiet --generate-hashes --allow-unsafe --strip-extras "$@"
    }

    if [ -f pyproject.toml ]; then
      compile "$@" --output-file requirements.txt pyproject.toml
      # The development file is constrained by the shipped one, compiled just
      # above, so every shipped package has the same version in both and the
      # tests run against what the image ships.
      compile "$@" --extra dev --constraint requirements.txt --output-file requirements-dev.txt pyproject.toml
    else
      compile "$@" --output-file requirements.txt requirements.in
    fi
  ' sh "$@"
