// Run with: node --test scripts/check-mirror.test.mjs
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-mirror.sh')
const TAG = '2026.12.5'
const roots = []
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })))

// A clone with two bare remotes that both have acc, main and the tag.
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'check-mirror-'))
  roots.push(root)
  const cwd = join(root, 'clone')
  execFileSync('git', ['init', '-q', '-b', 'acc', cwd])
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim()
  const commit = () => {
    git('commit', '-q', '--allow-empty', '-m', 'x')
    return git('rev-parse', 'HEAD')
  }
  commit()
  git('tag', '-a', TAG, '-m', TAG)
  for (const remote of ['origin', 'gitlab']) {
    execFileSync('git', ['init', '-q', '--bare', join(root, remote)])
    git('remote', 'add', remote, join(root, remote))
    git('push', '-q', remote, 'acc:acc', 'acc:main', TAG)
  }
  const run = (...args) => spawnSync('bash', [SCRIPT, ...args], { cwd, encoding: 'utf8' })
  return { git, commit, run }
}

test('equal refs pass', () => {
  const { status, stdout, stderr } = setup().run(TAG)
  assert.equal(status, 0, stderr)
  assert.equal(stdout.match(/✅/g).length, 3)
})

test('a branch that is behind fails, and the printed push repairs it', () => {
  const { git, commit, run } = setup()
  const sha = commit()
  git('push', '-q', 'origin', 'acc:acc')
  const { status, stdout } = run()
  assert.equal(status, 1)
  const push = stdout.match(/git push gitlab (\S+)/)
  assert.equal(push[1], `${sha}:refs/heads/acc`)
  git('push', '-q', 'gitlab', push[1])
  assert.equal(run().status, 0)
})

test('a branch and a tag that GitLab lacks are reported with their push', () => {
  const { git, run } = setup()
  git('push', '-q', 'gitlab', ':refs/heads/acc', `:refs/tags/${TAG}`)
  const { status, stdout } = run(TAG)
  assert.equal(status, 1)
  for (const [, refspec] of stdout.matchAll(/git push gitlab (\S+)/g)) git('push', '-q', 'gitlab', refspec)
  assert.equal(run(TAG).status, 0)
})

test('a branch with commits of its own gets no push', () => {
  const { git, commit, run } = setup()
  commit()
  git('push', '-q', 'gitlab', 'acc:main')
  const { status, stdout } = run()
  assert.equal(status, 1)
  assert.match(stdout, /refs\/heads\/main has diverged/)
  assert.doesNotMatch(stdout, /git push/)
})

// GitLab before the first promotion: main has its own commits, and there is no acc.
test('a diverged ref holds back the pushes of the others', () => {
  const { git, commit, run } = setup()
  git('push', '-q', 'gitlab', ':refs/heads/acc')
  commit()
  git('push', '-q', 'gitlab', 'acc:main')
  const { status, stdout } = run()
  assert.equal(status, 1)
  assert.match(stdout, /refs\/heads\/acc is behind or missing/)
  assert.match(stdout, /refs\/heads\/main has diverged/)
  assert.doesNotMatch(stdout, /git push/)
})

test('another tag of the same name gets no push', () => {
  const { git, commit, run } = setup()
  commit()
  git('tag', '-f', '-a', TAG, '-m', TAG)
  git('push', '-q', '-f', 'gitlab', TAG)
  const { status, stdout } = run(TAG)
  assert.equal(status, 1)
  assert.match(stdout, /has diverged/)
  assert.doesNotMatch(stdout, /git push/)
})

test('a tag that is not on GitHub fails', () => {
  const { status, stdout } = setup().run('2026.12.6')
  assert.equal(status, 1)
  assert.match(stdout, /refs\/tags\/2026\.12\.6 is not on GitHub/)
})

test('a missing or unreachable mirror fails', () => {
  const { git, run } = setup()
  git('remote', 'remove', 'gitlab')
  const { status, stderr } = run()
  assert.equal(status, 1)
  assert.match(stderr, /cannot read gitlab/)
})
