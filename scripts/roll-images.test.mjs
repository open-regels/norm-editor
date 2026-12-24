// Run with: node --test scripts/roll-images.test.mjs
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'roll-images.sh')
const TAG = 'a'.repeat(40)
const APPS = ['backend', 'nlp-api', 'rdf-api', 'web']

const root = mkdtempSync(join(tmpdir(), 'roll-images-test-'))
after(() => rmSync(root, { recursive: true, force: true }))

// Stands in for az. Every image exists and every new revision is healthy at once.
// The app itself names the old revision as the serving one for the first
// $LAG_<app> answers, as Azure does shortly after a revision turns healthy. The
// first $ERRORS_<app> of those questions fail.
const FAKE_AZ = `#!/usr/bin/env bash
set -euo pipefail
case "$1 $2" in
  "acr manifest") [ -z "\${NO_IMAGES:-}" ] || exit 3; echo sha256:0; exit 0 ;;
  "account show") echo sub; exit 0 ;;
esac
while [ $# -gt 0 ]; do
  case "$1" in
    --method) method=$2; shift ;;
    --url) url=\${2%%\\?*}; shift ;;
    --query) query=$2; shift ;;
  esac
  shift
done
app=\${url##*/containerApps/}; app=\${app%%/*}
if [ "$method" = patch ]; then
  echo "$app" >> "$STATE/patched"
elif [ "\${url%/revisions/*}" != "$url" ]; then
  echo '{"properties":{"provisioningState":"Provisioned","healthState":"Healthy","runningState":"Running"}}'
elif [ "\${query:-}" = properties.latestReadyRevisionName ]; then
  echo x >> "$STATE/asked-$app"
  asked=$(wc -l < "$STATE/asked-$app")
  lag="LAG_\${app//-/_}" errors="ERRORS_\${app//-/_}"
  if [ "$asked" -le "\${!errors:-0}" ]; then echo "ERROR: 503" >&2; exit 1; fi
  if [ "$asked" -le "\${!lag:-0}" ]; then echo "$app--old"; else echo "$app--new"; fi
elif [ -n "\${query:-}" ]; then
  echo "unexpected query: $query" >&2; exit 1
else
  containers='{"name":"'$app'","image":"r.azurecr.io/interpretation-editor-'$app':old"}'
  if [ "$app" = web ]; then
    containers='{"name":"nginx","image":"r.azurecr.io/interpretation-editor-nginx:old"},{"name":"web","image":"r.azurecr.io/interpretation-editor-gui:old"}'
  fi
  echo '{"properties":{"template":{"containers":['"$containers"']}}}'
fi
`

// Stands in for jq on Windows, which ends its lines with \r\n.
const WINDOWS_JQ = `#!/usr/bin/env bash
set -o pipefail
PATH=\${PATH#*:} jq "$@" | sed 's/$/\\r/'
`

let count = 0
function roll(env, tag = TAG) {
  const state = join(root, `run-${++count}`)
  mkdirSync(state)
  writeFileSync(join(state, 'az'), FAKE_AZ, { mode: 0o755 })
  writeFileSync(join(state, 'sleep'), '#!/bin/sh\n', { mode: 0o755 })
  if (env.WINDOWS) writeFileSync(join(state, 'jq'), WINDOWS_JQ, { mode: 0o755 })
  const result = spawnSync('bash', [SCRIPT, 'some-rg', tag], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: state + delimiter + process.env.PATH,
      STATE: state,
      REVISION_SUFFIX: 'new',
      ...env,
    },
  })
  const file = join(state, 'patched')
  return { ...result, patched: existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [] }
}

// The rollback of the first promotion uses the tag pre-regime.
describe(
  'a tag that is not a sha',
  { skip: process.platform === 'win32' && 'needs a Unix bash; CI runs it on Linux' },
  () => {
    test('is rolled out, also with the default revision suffix', () => {
      const result = roll({ REVISION_SUFFIX: '', SWITCH_SECONDS: '0' }, 'pre-regime')
      assert.match(result.stdout, /to pre-regime \(revision suffix: rpre-reg-\d{14}\)/)
      assert.deepEqual(result.patched, ['backend'])
    })

    test('fails when the images do not exist, before anything changes', () => {
      const result = roll({ NO_IMAGES: '1' }, 'pre-regime')
      assert.equal(result.status, 1)
      assert.match(result.stdout, /interpretation-editor-backend:pre-regime not found/)
      assert.match(result.stderr, /images missing for pre-regime/)
      assert.deepEqual(result.patched, [])
    })
  },
)

describe(
  'the serving revision',
  { skip: process.platform === 'win32' && 'needs a Unix bash; CI runs it on Linux' },
  () => {
    test('all apps switch at once', () => {
      const result = roll({})
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(result.patched, APPS)
    })

    test('the line endings of jq on Windows do not matter', () => {
      const result = roll({ WINDOWS: '1' })
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(result.patched, APPS)
      assert.match(result.stdout, /web: nginx=interpretation-editor-nginx:a+, web=interpretation-editor-gui:a+\n/)
    })

    test('an app that names its old revision for a while is waited for', () => {
      const result = roll({ LAG_nlp_api: '3' })
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(result.patched, APPS)
    })

    test('an app that never switches fails, and the next app is not touched', () => {
      const result = roll({ LAG_nlp_api: '1000000', SWITCH_SECONDS: '1' })
      assert.equal(result.status, 1)
      assert.match(result.stderr, /nlp-api is still serving nlp-api--old after 1s, expected nlp-api--new/)
      assert.deepEqual(result.patched, ['backend', 'nlp-api'])
    })

    test('a failing az is asked again', () => {
      const result = roll({ ERRORS_nlp_api: '2' })
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(result.patched, APPS)
    })

    test('an az that keeps failing is not a pass, and its error is shown', () => {
      const result = roll({ ERRORS_nlp_api: '1000000', SWITCH_SECONDS: '1' })
      assert.equal(result.status, 1)
      assert.match(result.stderr, /ERROR: 503/)
      assert.match(result.stderr, /unknown revision \(az failed\) after 1s/)
      assert.deepEqual(result.patched, ['backend', 'nlp-api'])
    })
  },
)
