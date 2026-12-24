#!/bin/sh
# unused-accepted.sh — lists the accepted advisories that no audited package has, so that
# their lines can be removed.
#
# Usage: sh scripts/unused-accepted.sh <seen file> <list>...
# The seen file is what audit-tree.mjs and audit-requirements.sh wrote to
# AUDIT_ACCEPTED_SEEN. Run this only after all of them, and only when each could run:
# otherwise an advisory can be missing because nobody looked.
#
# Prints a Markdown list, empty when every line is in use. Exits 0 either way.

set -eu

seen=$1
shift
[ -f "$seen" ]
for list; do
  [ -f "$list" ]
  name=${list##*/}
  tr -d '\r' < "$list" | sed -e '/^[[:space:]]*#/d' -e '/^[[:space:]]*$/d' -e 's/[[:space:]].*//' | sort -u |
    while IFS= read -r id; do
      if ! tr -d '\r' < "$seen" | grep -qxF "$name $id"; then
        echo "- \`$id\` in \`scripts/$name\`: no audited package has it any more, so remove the line"
      fi
    done
done
