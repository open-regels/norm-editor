#!/usr/bin/env bash
set -euo pipefail

# check-mirror.sh — compare acc, main and a release tag on GitLab with GitHub.
#
# Ported from open-regels/linked-data-explorer 5654a6b, with the tag added.
#
# GitLab is a mirror that is updated by hand at the end of a release. This script
# changes nothing on either side: for the refs that are behind it prints the pushes. A
# ref with commits that GitHub does not have, or a tag that differs, must not be
# overwritten: find out where it came from first. Until then no push is printed at all.
#
# Usage, in a clone with the remotes `origin` (GitHub) and `gitlab`:
#   scripts/check-mirror.sh [<release>]
#
#   scripts/check-mirror.sh 2026.12.5
#
# Exits 0 when everything is equal, 1 when it is not or could not be compared.

if [ $# -gt 1 ] || [[ "${1:-}" == -* ]]; then
  sed -n '/^# Usage/,/^$/s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" >&2
  exit 1
fi

refs=(refs/heads/acc refs/heads/main)
[ $# -eq 0 ] || refs+=("refs/tags/$1")

# The refs as the servers have them now, not as this clone remembers them.
github=$(git ls-remote origin "${refs[@]}") || { echo "❌ cannot read origin" >&2; exit 1; }
gitlab=$(git ls-remote gitlab "${refs[@]}") || { echo "❌ cannot read gitlab" >&2; exit 1; }

hash_of() { # <ls-remote output> <ref>
  awk -v ref="$2" '$2 == ref { print $1 }' <<< "$1"
}

status=0
diverged=0
pushes=()
for ref in "${refs[@]}"; do
  ours=$(hash_of "$github" "$ref")
  theirs=$(hash_of "$gitlab" "$ref")
  if [ -z "$ours" ]; then
    echo "❌ $ref is not on GitHub"
    status=1
    continue
  fi
  if [ "$ours" = "$theirs" ]; then
    echo "✅ $ref is equal (${ours:0:7})"
    continue
  fi
  status=1

  # The comparison and the push need the commits in this clone. Only FETCH_HEAD moves.
  git fetch --quiet --no-tags origin "$ref"
  if [ -n "$theirs" ]; then
    git fetch --quiet --no-tags gitlab "$ref"
    if [[ "$ref" == refs/tags/* ]] || ! git merge-base --is-ancestor "$theirs" "$ours"; then
      echo "❌ $ref has diverged: GitLab ${theirs:0:7}, GitHub ${ours:0:7}. Stop, and do not force it."
      diverged=1
      continue
    fi
  fi
  echo "❌ $ref is behind or missing on GitLab"
  pushes+=("git push gitlab $ours:$ref")
done

if [ "$diverged" = 1 ]; then
  echo "Nothing must be pushed until that is solved."
elif [ "${#pushes[@]}" -gt 0 ]; then
  echo "Update GitLab with:"
  printf '   %s\n' "${pushes[@]}"
fi
exit "$status"
