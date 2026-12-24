// Run with: node --test scripts/unused-accepted.test.mjs
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'unused-accepted.sh')
const root = mkdtempSync(join(tmpdir(), 'unused-accepted-test-'))
after(() => rmSync(root, { recursive: true, force: true }))

function run(seen, npm, pip) {
  writeFileSync(join(root, 'seen'), seen)
  writeFileSync(join(root, 'npm.txt'), npm)
  writeFileSync(join(root, 'pip.txt'), pip)
  const { status, stdout } = spawnSync('sh', [SCRIPT, 'seen', 'npm.txt', 'pip.txt'], { cwd: root, encoding: 'utf8' })
  return { status, ids: [...stdout.matchAll(/^- `(.*?)` in `scripts\/(.*?)`/gm)].map((m) => `${m[2]} ${m[1]}`) }
}

test('one component that has the advisory is enough', () => {
  assert.deepEqual(run('npm.txt GHSA-a\nnpm.txt GHSA-a\n', '# comment\n\nGHSA-a # Reason\n', '# none\n'), { status: 0, ids: [] })
})

test('names what nothing has, per list, and does not fail', () => {
  assert.deepEqual(run('npm.txt GHSA-a\n', 'GHSA-a # x\r\nGHSA-b # x\r\n', 'GHSA-a # x\n'), {
    status: 0,
    ids: ['npm.txt GHSA-b', 'pip.txt GHSA-a'],
  })
  assert.deepEqual(run('npm.txt GHSA-ab\n', 'GHSA-a # x\n', ''), { status: 0, ids: ['npm.txt GHSA-a'] })
})

test('a file that is missing is an error', () => {
  assert.notEqual(spawnSync('sh', [SCRIPT, 'absent', 'npm.txt'], { cwd: root }).status, 0)
  assert.notEqual(spawnSync('sh', [SCRIPT, 'seen', 'absent'], { cwd: root }).status, 0)
})
