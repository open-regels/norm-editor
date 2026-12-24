#!/bin/sh
# smoke-image.sh — start one image and check that it answers.
#
# Starts a container on a free local port and polls the component's probe until it
# answers 200. Prints the container's log when it does not within 60 seconds, or
# when the container stops. The container is always removed.
#
# Usage:
#   scripts/smoke-image.sh <component> <image-ref>
#
#   scripts/smoke-image.sh backend interpretation-editor-backend:test

set -eu

TIMEOUT=60

if [ $# -ne 2 ]; then
  echo "Usage: scripts/smoke-image.sh <component> <image-ref>" >&2
  exit 1
fi
component=$1
image=$2

# From here on the positional parameters hold extra `docker create` options.
set --
case "$component" in
  backend) port=3000 path=/health ;;
  gui) port=8080 path=/ ;;
  rdf-api) port=5001 path=/health ;;
  nlp-api) port=8081 path=/health ;;
  # its entrypoint refuses to start without a domain for the upstreams
  nginx) port=80 path=/api/test && set -- -e ACA_DOMAIN=example.invalid ;;
  *)
    echo "❌ Unknown component '$component' (backend, gui, rdf-api, nlp-api or nginx)" >&2
    exit 1
    ;;
esac

# create and start apart: a container that cannot start exists all the same, and
# its id is needed to remove it
id=$(docker create -p "127.0.0.1::$port" "$@" "$image")
trap 'docker rm -f "$id" >/dev/null' EXIT
trap 'exit 1' HUP INT TERM

fail() {
  echo "❌ $component: $1" >&2
  echo "--- docker logs" >&2
  docker logs "$id" >&2 || true
  exit 1
}

docker start "$id" >/dev/null || fail "$image does not start"

deadline=$(($(date +%s) + TIMEOUT))
code=none
while [ "$(date +%s)" -lt "$deadline" ]; do
  [ "$(docker inspect -f '{{.State.Running}}' "$id")" = true ] || fail "the container stopped"
  address=$(docker port "$id" "$port/tcp" | head -n 1)
  # Safe: this calls a container on this machine.
  # nosemgrep: trailofbits.generic.curl-unencrypted-url.curl-unencrypted-url
  code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "http://$address$path") || true
  if [ "$code" = 200 ]; then
    echo "✅ $component answers 200 on :$port$path"
    exit 0
  fi
  sleep 1
done
fail "no 200 on :$port$path within $TIMEOUT seconds (last: HTTP $code)"
