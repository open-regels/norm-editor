// Run with: node --test scripts/generate-changelog.test.mjs
import { describe, test, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'generate-changelog.mjs')

// Drop GIT_DIR and friends: when run from a git hook they would point the
// commands below at the real repository instead of the temporary one. GITHUB_* is
// there when the tests run on GitHub, and would name that run as the build.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && !k.startsWith('GITHUB_')),
)

function git(repo, ...args) {
  execFileSync('git', args, { cwd: repo, env, stdio: 'pipe' })
}

function commit(repo, message) {
  git(repo, 'commit', '--allow-empty', '-m', message)
}

// a repository with its own copy of the script, which finds its root from its own path
function makeRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'changelog-test-'))
  git(repo, 'init')
  git(repo, 'config', 'user.name', 'Test')
  git(repo, 'config', 'user.email', 'test@example.com')
  git(repo, 'config', 'commit.gpgsign', 'false')
  git(repo, 'config', 'tag.gpgsign', 'false')
  mkdirSync(join(repo, 'scripts'))
  copyFileSync(SCRIPT, join(repo, 'scripts', 'generate-changelog.mjs'))
  commit(repo, 'feat: first')
  return repo
}

function run(repo, extraEnv = {}) {
  return spawnSync(process.execPath, [join(repo, 'scripts', 'generate-changelog.mjs'), '--stdout'], {
    env: { ...env, ...extraEnv },
    encoding: 'utf8',
  })
}

function versions(repo) {
  const result = run(repo)
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout).releases.map((r) => r.version)
}

describe('release names', () => {
  let repo // one tag, one commit after it
  let untagged

  const write = (dir, content) => writeFileSync(join(dir, 'RELEASE'), content)

  before(() => {
    repo = makeRepo()
    git(repo, 'tag', '2026.07.1')
    commit(repo, 'fix: second')
    untagged = makeRepo()
  })

  afterEach(() => {
    for (const dir of [repo, untagged]) rmSync(join(dir, 'RELEASE'), { force: true })
  })

  after(() => {
    for (const dir of [repo, untagged]) rmSync(dir, { recursive: true, force: true })
  })

  test('no RELEASE: commits after the newest tag are Unreleased', () => {
    assert.deepEqual(versions(repo), ['Unreleased', '2026.07.1'])
  })

  test('RELEASE names the commits after the newest tag', () => {
    write(repo, '2026.12.0\n')
    assert.deepEqual(versions(repo), ['2026.12.0', '2026.07.1'])
  })

  test('RELEASE with CRLF works', () => {
    write(repo, '2026.12.0\r\n')
    assert.equal(versions(repo)[0], '2026.12.0')
  })

  test('RELEASE whose tag exists: later commits are Unreleased', () => {
    write(repo, '2026.07.1\n')
    assert.deepEqual(versions(repo), ['Unreleased', '2026.07.1'])
  })

  test('no tags at all: RELEASE still names the commits', () => {
    write(untagged, '2026.12.0\n')
    assert.deepEqual(versions(untagged), ['2026.12.0'])
  })

  test('a malformed RELEASE fails', () => {
    write(repo, 'v2026.12\n')
    const result = run(repo)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /RELEASE must be one line YYYY\.MM\.patch/)
  })
})

describe('build provenance', () => {
  const GITHUB = {
    GITHUB_SHA: '2a625d0000000000000000000000000000000000',
    GITHUB_RUN_NUMBER: '21',
    GITHUB_RUN_ID: '51638727735',
  }
  let repo

  before(() => {
    repo = makeRepo()
  })
  after(() => {
    rmSync(repo, { recursive: true, force: true })
  })

  const build = (extraEnv) => {
    const result = run(repo, extraEnv)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout).build
  }

  test('names the commit and the run on GitHub Actions', () => {
    assert.deepEqual(build(GITHUB), { sha: GITHUB.GITHUB_SHA, run: '21', runId: '51638727735' })
  })

  test('is null outside GitHub Actions', () => {
    assert.equal(build({}), null)
  })

  test('an incomplete or malformed set fails instead of naming a wrong build', () => {
    for (const wrong of [
      { GITHUB_RUN_ID: '' },
      { GITHUB_RUN_NUMBER: '' },
      { GITHUB_SHA: '2a625d0' },
      { GITHUB_RUN_ID: '1/../../x' },
    ]) {
      const result = run(repo, { ...GITHUB, ...wrong })
      assert.equal(result.status, 1, JSON.stringify(wrong))
      assert.match(result.stderr, /GITHUB_SHA, GITHUB_RUN_NUMBER and GITHUB_RUN_ID/)
    }
  })
})
