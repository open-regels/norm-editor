#!/bin/sh
# audit-requirements.sh — compares compiled Python requirements with the advisories
# that PyPI has for exactly those versions, using pip-audit.
#
# Ported from open-regels/cprmv 71fb758.
#
# It fails on every advisory in a version that is shipped, unless pip-audit-accepted.txt
# has its id; pip-audit reports no severity, so there is no threshold. Accepted ones, and
# those in versions that only the files after --development have, are listed. A version
# that pip-audit left out of its report counts as "could not run", in both kinds of file.
#
# Usage: sh scripts/audit-requirements.sh <label> [<shipped file>...]
#          [--development <development file>...]
# A shipped file is one that an image installs.
# AUDIT_REPORT_FILE:   the Markdown section is also appended to this file.
# PIP_AUDIT_ACCEPTED:  the accepted advisories; pip-audit-accepted.txt next to this
#                      script when not set.
# AUDIT_ACCEPTED_SEEN: the accepted ids that were found are appended to this file, for
#                      unused-accepted.sh.
# AUDIT_TIME_LIMIT:    seconds that pip-audit may take per file; 60 when not set.
# Needs pip-audit, jq and timeout. Reads the versions only and installs nothing.
#
# Exits 0 when nothing fails, 1 on an advisory in a shipped version that is not accepted,
# and 2 when the audit could not run, which must never read as clean.

set -eu

label=${1:-}
last=''
for last; do :; done
if [ "$#" -lt 2 ] || [ "$last" = --development ]; then
  echo "Usage: scripts/audit-requirements.sh <label> [<shipped file>...] [--development <file>...]" >&2
  exit 2
fi
shift
accepted=${PIP_AUDIT_ACCEPTED:-$(dirname "$0")/pip-audit-accepted.txt}
limit=${AUDIT_TIME_LIMIT:-60}

# A command that fails unexpectedly must not leave with 1, which means "advisory".
finished=false
tmp=''
trap 'code=$?; [ -z "$tmp" ] || rm -rf "$tmp"; [ "$finished" = true ] || [ "$code" -eq 2 ] || exit 2' EXIT
tmp=$(mktemp -d)

write() {
  { printf '### %s\n\n' "$label"; cat; echo; } > "$tmp/section.md"
  cat "$tmp/section.md"
  if [ -n "${AUDIT_REPORT_FILE:-}" ]; then
    cat "$tmp/section.md" >> "$AUDIT_REPORT_FILE"
  fi
}

could_not_run() {
  echo "- **The audit could not run**: \`$1\`" | write
  exit 2
}

[ -f "$accepted" ] || could_not_run "the list of accepted advisories is missing"
entries=$(tr -d '\r' < "$accepted" | grep -vE '^[[:space:]]*(#|$)' || true)
if printf '%s\n' "$entries" | grep -vE '^$|^(GHSA|PYSEC|CVE)-[A-Za-z0-9-]+[[:space:]]+#[[:space:]]*[^[:space:]]' > /dev/null; then
  could_not_run "a line in the list of accepted advisories is not an id, a # and a reason"
fi
printf '%s\n' "$entries" | sed 's/[[:space:]].*//' | jq -R . | jq -s 'map(select(. != ""))' > "$tmp/accepted.json"

shipped=true
for file; do
  if [ "$file" = --development ]; then
    shipped=false
    continue
  fi
  [ -f "$file" ] || could_not_run "$file is missing"
  # pip-audit exits 1 when it finds something and also when it fails, so its report
  # decides. Its messages go to the job log.
  code=0
  timeout --kill-after=5 "$limit" pip-audit --disable-pip --no-deps --requirement "$file" \
    --format json --progress-spinner off > "$tmp/report.json" || code=$?
  if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then
    could_not_run "pip-audit did not finish within $limit seconds for $file"
  fi
  if [ "$code" -gt 1 ] ||
    ! jq -es 'length == 1 and (.[0].dependencies | type == "array")' "$tmp/report.json" > /dev/null; then
    could_not_run "pip-audit gave no report for $file (exit $code)"
  fi
  # A version PyPI does not know has a skip_reason; it was not audited.
  audited=$(jq '[.dependencies[] | select(has("skip_reason") | not)] | length' "$tmp/report.json")
  pinned=$(grep -cE '^[A-Za-z0-9._-]+(\[[^]]*\])?==' "$file" || true)
  if [ "$pinned" -eq 0 ] || [ "$audited" -ne "$pinned" ]; then
    could_not_run "pip-audit audited $audited of the $pinned versions in $file"
  fi
  jq --arg file "${file##*/}" --argjson shipped "$shipped" \
    '.dependencies[] | . + {file: $file, shipped: $shipped}' "$tmp/report.json" >> "$tmp/all.json"
done

# One line per version of a package, with the files it is in and its advisories. A version
# counts as shipped when one of those files is.
jq -s --slurpfile accepted "$tmp/accepted.json" '
  def name: ascii_downcase | gsub("[-_.]+"; "-");
  [.[] | . as $package | .vulns[] | . as $vuln | {
    name: $package.name, version: $package.version, file: $package.file, shipped: $package.shipped, id,
    aliases: ((.aliases // []) - [.id] | unique),
    fixed: (.fix_versions // []),
    accepted: ($accepted[0] | map(select(. as $id | [$vuln.id, ($vuln.aliases // [])[]] | index($id) != null)))
  }]
  | group_by([(.name | name), .version])
  | map((map(.shipped) | any) as $shipped | map(.shipped = $shipped)) | add // []
' "$tmp/all.json" > "$tmp/found.json"

jq -r '
  def code: "`" + (tostring | gsub("\\s+"; " ") | gsub("`"; "\u0027")) + "`";
  # An accepted entry is accepted under all its ids, so it names them all.
  def advisory: (.id | code)
    + (if .accepted == [] or .aliases == [] then "" else ", also " + (.aliases | map(code) | join(", ")) end)
    + (if .fixed == [] then " (no fixed version)" else " (fixed in " + (.fixed | map(code) | join(", ")) + ")" end);
  def lines: group_by([.name, .version]) | map(
    "- \(.[0].name | code) \(.[0].version | code) in "
    + (map(.file) | unique | map(code) | join(" and "))
    + ": " + (unique_by(.id) | map(advisory) | join(", ")));
  (map(select(.accepted == [] and .shipped)) | lines) as $failing
  | (map(select(.accepted != [])) | lines) as $known
  | (map(select(.accepted == [] and (.shipped | not))) | lines) as $development
  | (if $failing == [] then [] else ["**Known advisories in shipped versions: this fails the audit**", ""] + $failing + [""] end)
  + (if $known == [] then [] else ["**Accepted** (does not fail; SECURITY-PIPELINE.md has the reason)", ""] + $known + [""] end)
  + (if $development == [] then [] else ["**In development requirements only** (not shipped, does not fail)", ""] + $development + [""] end)
  | if . == [] then "No known advisories." else .[:-1][] end
' "$tmp/found.json" > "$tmp/body.md"
if [ -n "${AUDIT_ACCEPTED_SEEN:-}" ]; then
  jq -r --arg list "${accepted##*/}" 'map(.accepted[]) | unique[] | "\($list) \(.)"' \
    "$tmp/found.json" >> "$AUDIT_ACCEPTED_SEEN"
fi
write < "$tmp/body.md"

finished=true
if grep -q '^\*\*Known advisories in shipped' "$tmp/body.md"; then
  exit 1
fi
exit 0
