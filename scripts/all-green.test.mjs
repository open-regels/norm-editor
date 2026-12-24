// Run with: node --test scripts/all-green.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allGreen } from './all-green.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'all-green.mjs')

test('every result success is green', () => {
  assert.deepEqual(allGreen({ a: { result: 'success' } }), { ok: true, notGreen: [] })
})

for (const result of ['failure', 'cancelled', 'skipped']) {
  test(`${result} is not green`, () => {
    assert.deepEqual(allGreen({ a: { result: 'success' }, b: { result } }), {
      ok: false,
      notGreen: [`b: ${result}`],
    })
  })
}

test('no jobs at all is not green', () => {
  assert.equal(allGreen({}).ok, false)
})

// The exit code is what the workflow sees, so the command is tested as well.
function run(needs) {
  const env = { ...process.env }
  delete env.NEEDS
  if (needs !== undefined) env.NEEDS = needs
  return spawnSync(process.execPath, [SCRIPT], { env, encoding: 'utf8' })
}

test('the command exits 0 only when all are green', () => {
  assert.equal(run('{"a":{"result":"success","outputs":{}}}').status, 0)

  const red = run('{"a":{"result":"success"},"b":{"result":"skipped"}}')
  assert.equal(red.status, 1)
  assert.match(red.stderr, /b: skipped/)
})

test('the command fails when NEEDS is missing, empty or not a JSON object', () => {
  for (const needs of [undefined, '', '{}', 'null', '[]', 'nonsense']) {
    assert.equal(run(needs).status, 1, `NEEDS=${needs}`)
  }
})
