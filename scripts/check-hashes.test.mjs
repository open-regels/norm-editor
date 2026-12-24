// Run with: node --test scripts/check-hashes.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkHashes } from './check-hashes.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-hashes.mjs')
const HASH = `--hash=sha256:${'a1'.repeat(32)}`
const GOOD = `#\n# generated\n#\nflask==3.1.3 \\\n    ${HASH} \\\n    ${HASH}\n    # via -r x\ntorch==2.13.0 ; python_version >= "3.14" \\\n    ${HASH}\n`

test('pins with hashes pass and are counted', () => {
  assert.deepEqual(checkHashes(GOOD), { pins: 2, problems: [] })
  assert.deepEqual(checkHashes(GOOD.replaceAll('\n', '\r\n')), { pins: 2, problems: [] })
})

for (const [name, text] of [
  ['a pin without a hash', `${GOOD}click==8.1.0\n    # via flask\n`],
  ['a pin whose hash lines were cut off', `${GOOD}click==8.1.0 \\\n`],
  ['a hash that is too short', `${GOOD}click==8.1.0 --hash=sha256:abc\n`],
  ['a hash inside a comment', `${GOOD}click==8.1.0 # ${HASH}\n`],
  ['a version range', `${GOOD}click>=8.1.0 ${HASH}\n`],
  ['a direct url', `${GOOD}click @ https://example.org/click.whl ${HASH}\n`],
  ['another index', `--index-url https://example.org/simple\n${GOOD}`],
]) {
  test(`${name} is a problem`, () => {
    assert.equal(checkHashes(text).problems.length, 1)
  })
}

// The exit code is what the workflow sees, so the command is tested as well.
function run(...files) {
  const dir = mkdtempSync(join(tmpdir(), 'check-hashes-'))
  try {
    const paths = files.map((text, i) => {
      const path = join(dir, `requirements-${i}.txt`)
      if (text !== null) writeFileSync(path, text)
      return path
    })
    return spawnSync(process.execPath, [SCRIPT, ...paths], { encoding: 'utf8' }).status
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('the command exits 0 only when every file is hashed', () => {
  assert.equal(run(GOOD, GOOD), 0)
  assert.equal(run(GOOD, 'click==8.1.0\n'), 1)
})

test('no pins, a missing file or no file at all is a failure', () => {
  assert.equal(run('# nothing here\n'), 1)
  assert.equal(run(null), 1)
  assert.equal(run(), 1)
})
