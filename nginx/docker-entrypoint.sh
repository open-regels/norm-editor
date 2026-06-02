#!/bin/sh
set -e

# Read the nameserver ACA configured for this container
NAMESERVER=$(grep '^nameserver' /etc/resolv.conf | head -1 | awk '{print $2}')

if [ -z "$NAMESERVER" ]; then
  echo "ERROR: could not determine nameserver from /etc/resolv.conf" >&2
  exit 1
fi

# ACA_DOMAIN is passed as an environment variable from the Bicep template
if [ -z "$ACA_DOMAIN" ]; then
  echo "ERROR: ACA_DOMAIN environment variable is not set" >&2
  exit 1
fi

echo "Using DNS resolver: $NAMESERVER"
echo "Using ACA domain:   $ACA_DOMAIN"

sed -i "s/__NAMESERVER__/$NAMESERVER/g" /etc/nginx/conf.d/default.conf
sed -i "s/__DOMAIN__/$ACA_DOMAIN/g"    /etc/nginx/conf.d/default.conf

exec nginx-debug -g "daemon off;"
