// Run with: node --test scripts/promotion-sha.test.mjs
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acceptanceState, promotionSha } from './promotion-sha.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'promotion-sha.mjs')

// Drop GIT_DIR and friends: when run from a git hook they would point every git
// command here, promotionSha's included, at the real repository.
for (const key of Object.keys(process.env)) {
  if (key.startsWith('GIT_')) delete process.env[key]
}

const root = mkdtempSync(join(tmpdir(), 'promotion-test-'))
after(() => rmSync(root, { recursive: true, force: true }))

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
}

function commitFile(cwd, name, content = name) {
  writeFileSync(join(cwd, name), content)
  git(cwd, 'add', name)
  git(cwd, 'commit', '-m', `feat: ${name}`)
  return git(cwd, 'rev-parse', 'HEAD')
}

// What the runner has after fetching: acc as origin/acc.
function fetchAcc(cwd) {
  git(cwd, 'update-ref', 'refs/remotes/origin/acc', 'acc')
}

// main and acc share one commit, and acc is one commit ahead; main is checked out.
let count = 0
function makeRepo() {
  const cwd = join(root, `repo-${++count}`)
  mkdirSync(cwd)
  git(cwd, 'init', '--initial-branch=main')
  git(cwd, 'config', 'user.name', 'Test')
  git(cwd, 'config', 'user.email', 'test@example.com')
  git(cwd, 'config', 'commit.gpgsign', 'false')
  commitFile(cwd, 'first.txt')
  git(cwd, 'checkout', '-b', 'acc')
  const accHead = commitFile(cwd, 'released.txt')
  fetchAcc(cwd)
  git(cwd, 'checkout', 'main')
  return { cwd, accHead }
}

function makePromoted() {
  const repo = makeRepo()
  git(repo.cwd, 'merge', '--no-ff', '-m', 'Merge acc', 'acc')
  return repo
}

describe('the promoted commit', () => {
  test('a promotion merge returns the acc commit', () => {
    const { cwd, accHead } = makePromoted()
    assert.equal(promotionSha({ cwd }), accHead)
  })

  test('acc has moved on since: still the promoted commit', () => {
    const { cwd, accHead } = makePromoted()
    git(cwd, 'checkout', 'acc')
    commitFile(cwd, 'later.txt')
    fetchAcc(cwd)
    git(cwd, 'checkout', 'main')
    assert.equal(promotionSha({ cwd }), accHead)
  })

  test('a second promotion returns the newer acc commit', () => {
    const { cwd } = makePromoted()
    git(cwd, 'checkout', 'acc')
    const newer = commitFile(cwd, 'later.txt')
    fetchAcc(cwd)
    git(cwd, 'checkout', 'main')
    git(cwd, 'merge', '--no-ff', '-m', 'Merge acc', 'acc')
    assert.equal(promotionSha({ cwd }), newer)
  })

  test('a squash merge is refused', () => {
    const { cwd } = makeRepo()
    git(cwd, 'merge', '--squash', 'acc')
    git(cwd, 'commit', '-m', 'feat: squashed')
    assert.throws(() => promotionSha({ cwd }), /not a merge commit/)
  })

  test('a commit made on main after a promotion is refused', () => {
    const { cwd } = makePromoted()
    commitFile(cwd, 'hotfix.txt')
    assert.throws(() => promotionSha({ cwd }), /not a merge commit/)
  })

  test('a merge of another branch is refused', () => {
    const { cwd } = makeRepo()
    git(cwd, 'checkout', '-b', 'feature')
    commitFile(cwd, 'feature.txt')
    git(cwd, 'checkout', 'main')
    git(cwd, 'merge', '--no-ff', '-m', 'Merge feature', 'feature')
    assert.throws(() => promotionSha({ cwd }), /not on acc/)
  })

  test('a merge whose files differ from acc is refused', () => {
    const { cwd } = makeRepo()
    commitFile(cwd, 'only-on-main.txt')
    git(cwd, 'merge', '--no-ff', '-m', 'Merge acc', 'acc')
    assert.throws(() => promotionSha({ cwd }), /differs from/)
  })

  test('a merge of several branches at once is refused', () => {
    const { cwd } = makeRepo()
    git(cwd, 'checkout', '-b', 'feature')
    commitFile(cwd, 'feature.txt')
    git(cwd, 'checkout', 'main')
    commitFile(cwd, 'only-on-main.txt')
    git(cwd, 'merge', '--no-ff', '-m', 'Merge both', 'acc', 'feature')
    assert.throws(() => promotionSha({ cwd }), /merges 2 branches/)
  })
})

describe('what git cannot tell is an error', () => {
  test('origin/acc is missing', () => {
    const { cwd } = makePromoted()
    git(cwd, 'update-ref', '-d', 'refs/remotes/origin/acc')
    assert.throws(() => promotionSha({ cwd }), /cannot find origin\/acc/)
  })

  test('the clone is shallow', () => {
    const { cwd } = makePromoted()
    writeFileSync(join(cwd, '.git', 'shallow'), `${git(cwd, 'rev-parse', 'HEAD')}\n`)
    assert.throws(() => promotionSha({ cwd }), /full history/)
  })

  test('not a repository', () => {
    const cwd = join(root, 'empty')
    mkdirSync(cwd)
    // git would otherwise look for a repository above the temporary directory
    process.env.GIT_CEILING_DIRECTORIES = root
    try {
      assert.throws(() => promotionSha({ cwd }), /not a git repository/)
    } finally {
      delete process.env.GIT_CEILING_DIRECTORIES
    }
  })
})

test('run states', () => {
  const run = (status, conclusion) => ({ status, conclusion })
  assert.equal(acceptanceState([]), 'missing')
  for (const status of ['queued', 'in_progress', 'waiting', 'pending', 'requested']) {
    assert.equal(acceptanceState([run(status, '')]), 'running', status)
  }
  for (const conclusion of ['failure', 'cancelled', 'skipped', 'timed_out', 'neutral', '']) {
    assert.equal(acceptanceState([run('completed', conclusion)]), 'failed', conclusion)
  }
  assert.equal(acceptanceState([run('completed', 'success')]), 'green')
  // any success counts, otherwise the newest run, which comes first
  assert.equal(acceptanceState([run('completed', 'failure'), run('completed', 'success')]), 'green')
  assert.equal(acceptanceState([run('in_progress', ''), run('completed', 'success')]), 'green')
  assert.equal(acceptanceState([run('in_progress', ''), run('completed', 'failure')]), 'running')
  assert.equal(acceptanceState([run('completed', 'cancelled'), run('in_progress', '')]), 'failed')
})

// The command calls `gh`. A copy of node named gh, first on the PATH, stands in
// for it: Windows starts only a real .exe this way, not a script. The preloaded
// file answers and exits before node looks at the arguments as a script. It has one
// answer for `gh api` (main's current head) and one for `gh run` (the runs on acc).
describe('the command', () => {
  const bin = join(root, 'bin')
  const preload = join(root, 'fake-gh.cjs')
  const callsFile = join(root, 'gh-calls.txt')
  const REPO = 'some-owner/some-repo'
  const OTHER_SHA = '0123456789abcdef0123456789abcdef01234567'
  let promoted
  let mainHead

  before(() => {
    promoted = makePromoted()
    mainHead = git(promoted.cwd, 'rev-parse', 'HEAD')
    mkdirSync(bin)
    copyFileSync(process.execPath, join(bin, process.platform === 'win32' ? 'gh.exe' : 'gh'))
    writeFileSync(
      preload,
      `const { basename } = require('node:path')
       const { appendFileSync, writeSync } = require('node:fs')
       if (/^gh(\\.exe)?$/i.test(basename(process.execPath))) {
         // node makes the first argument, its script, an absolute path
         const command = basename(process.argv[1])
         const args = [command, ...process.argv.slice(2)]
         appendFileSync(process.env.FAKE_GH_CALLS, JSON.stringify(args) + '\\n')
         const { stdout = '', stderr = '', status = 0 } = JSON.parse(process.env.FAKE_GH)[command]
         writeSync(1, stdout)
         writeSync(2, stderr)
         process.exit(status)
       }`,
    )
  })

  // runs, main: { stdout, stderr, status } of the two calls; main's head is the
  // checked-out commit unless the test says otherwise.
  function run(cwd, runs, { main = { stdout: `${mainHead}\n` }, repo = REPO } = {}) {
    rmSync(callsFile, { force: true })
    const env = { ...process.env }
    const path = Object.keys(env).find((key) => key.toUpperCase() === 'PATH')
    env[path] = bin + delimiter + env[path]
    Object.assign(env, {
      NODE_OPTIONS: `--require="${preload.replaceAll('\\', '/')}"`,
      FAKE_GH_CALLS: callsFile,
      FAKE_GH: JSON.stringify({ api: main, run: runs }),
      GH_REPO: repo,
    })
    return spawnSync(process.execPath, [SCRIPT], { cwd, env, encoding: 'utf8' })
  }

  function calls() {
    if (!existsSync(callsFile)) return []
    return readFileSync(callsFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  }

  const answer = (...runs) => ({ stdout: JSON.stringify(runs) })
  const green = answer({ status: 'completed', conclusion: 'success' })

  test('prints the sha when main has not moved and acceptance is green, and asks gh for both', () => {
    const result = run(promoted.cwd, green)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, `sha=${promoted.accHead}\n`)
    assert.deepEqual(calls(), [
      ['api', `repos/${REPO}/git/ref/heads/main`, '--jq', '.object.sha'],
      [
        ...['run', 'list', '--workflow', 'ci.yml', '--branch', 'acc', '--event', 'push'],
        ...['--commit', promoted.accHead, '--json', 'status,conclusion'],
      ],
    ])
  })

  // origin/main says nothing here: actions/checkout sets it to the run's commit.
  test('an older run is refused when main has moved on, though origin/main has not', () => {
    git(promoted.cwd, 'update-ref', 'refs/remotes/origin/main', mainHead)
    const result = run(promoted.cwd, green, { main: { stdout: `${OTHER_SHA}\n` } })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /main has moved on since this run.*newest run.*roll back by hand/s)
  })

  const unknownHead = [
    ['gh fails', { stderr: 'HTTP 403: Resource not accessible', status: 1 }, /HTTP 403/],
    ['gh fails after the right answer', () => ({ stdout: mainHead, status: 1 }), /gh api repos.* failed/],
    ['no output', {}, /unreadable/],
    ['null', { stdout: 'null\n' }, /unreadable/],
    ['a short sha', () => ({ stdout: mainHead.slice(0, 7) }), /unreadable/],
    ['more than a sha', () => ({ stdout: `${mainHead}\n${mainHead}\n` }), /unreadable/],
  ]
  for (const [name, main, message] of unknownHead) {
    test(`exits 1 and prints no sha when main's head is unknown: ${name}`, () => {
      const result = run(promoted.cwd, green, { main: typeof main === 'function' ? main() : main })
      assert.equal(result.status, 1)
      assert.equal(result.stdout, '')
      assert.match(result.stderr, message)
    })
  }

  for (const repo of ['', 'no-owner', 'a/b/c']) {
    test(`exits 1 without asking gh when GH_REPO is '${repo}'`, () => {
      const result = run(promoted.cwd, green, { repo })
      assert.equal(result.status, 1)
      assert.equal(result.stdout, '')
      assert.match(result.stderr, /GH_REPO/)
      assert.deepEqual(calls(), [])
    })
  }

  const refused = [
    ['still running', answer({ status: 'in_progress', conclusion: '' }), /still running.*[Rr]e-run this job/s],
    ['failed', answer({ status: 'completed', conclusion: 'failure' }), /did not succeed.*[Rr]e-run the ci\.yml run/s],
    ['missing', answer(), /no ci\.yml run.*[Rr]e-run the ci\.yml run/s],
    ['unreadable: gh fails', { stderr: 'HTTP 403: Resource not accessible', status: 1 }, /HTTP 403/],
    ['unreadable: gh fails after a green answer', { ...green, status: 1 }, /gh run list failed/],
    ['unreadable: no output', {}, /unreadable/],
    ['unreadable: not JSON', { stdout: 'nonsense' }, /unreadable/],
    ['unreadable: not a list', { stdout: '{"status":"completed","conclusion":"success"}' }, /unreadable/],
    ['unreadable: null', { stdout: 'null' }, /unreadable/],
    ['unreadable: a run without a status', { stdout: '[{}]' }, /unreadable/],
    ['unreadable: a null run', { stdout: '[null]' }, /unreadable/],
  ]
  for (const [name, gh, message] of refused) {
    test(`exits 1 and prints no sha when acceptance is ${name}`, () => {
      const result = run(promoted.cwd, gh)
      assert.equal(result.status, 1)
      assert.equal(result.stdout, '')
      assert.match(result.stderr, message)
    })
  }

  test('a refused commit exits 1 without asking gh', () => {
    const { cwd } = makeRepo()
    const result = run(cwd, green)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /not a merge commit/)
    assert.deepEqual(calls(), [])
  })
})
