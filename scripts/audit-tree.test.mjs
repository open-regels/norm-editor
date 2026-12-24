// Run with: node --test scripts/audit-tree.test.mjs
// The real npm audits small lock files against a registry that this test runs.
import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'audit-tree.mjs')
const root = mkdtempSync(join(tmpdir(), 'audit-tree-test-'))
const URL_OF_ADVISORY = 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc'

const accepted = join(root, 'accepted.txt')
const seenFile = join(root, 'seen.txt')
beforeEach(() => {
  rmSync(seenFile, { force: true })
  writeFileSync(accepted, '# none\n')
})

// What the registry knows: package -> advisory. Every version is affected.
let advisories = {}
let asked = []
const server = createServer((req, res) => {
  const chunks = []
  req.on('data', (chunk) => chunks.push(chunk))
  req.on('end', () => {
    let answer = {}
    if (req.method === 'POST') {
      const raw = Buffer.concat(chunks)
      const names = Object.keys(JSON.parse(req.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw))
      asked.push(names)
      answer = Object.fromEntries(names.filter((n) => advisories[n]).map((n) => [n, [advisories[n]].flat()]))
    } else {
      const name = decodeURIComponent(req.url.slice(1))
      answer = { name, 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': { name, version: '1.0.0' } } }
    }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(answer))
  })
})
let registry
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  registry = `http://127.0.0.1:${server.address().port}/`
})
after(() => {
  server.close()
  rmSync(root, { recursive: true, force: true })
})

function project(name, { dependencies = {}, devDependencies = {} }) {
  const directory = join(root, name)
  mkdirSync(directory)
  const packages = { '': { name: 'fixture', version: '1.0.0', dependencies, devDependencies } }
  for (const [group, dev] of [[dependencies, false], [devDependencies, true]]) {
    for (const [dependency, version] of Object.entries(group)) {
      packages[`node_modules/${dependency}`] = { version, ...(dev && { dev }) }
    }
  }
  writeFileSync(join(directory, 'package.json'), JSON.stringify(packages['']))
  writeFileSync(
    join(directory, 'package-lock.json'),
    JSON.stringify({ name: 'fixture', version: '1.0.0', lockfileVersion: 3, requires: true, packages })
  )
  return directory
}

const advisory = (severity, title = 'A title') => ({
  id: 1,
  url: URL_OF_ADVISORY,
  title,
  severity,
  vulnerable_versions: '*',
  cwe: [],
  cvss: { score: 0, vectorString: null },
})

function run(directory, address = registry, extra = {}) {
  const reportFile = join(root, `report-${Math.random()}.md`)
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, 'acc (abc): backend', directory], {
      env: {
        ...process.env,
        AUDIT_REPORT_FILE: reportFile,
        NPM_AUDIT_ACCEPTED: accepted,
        AUDIT_ACCEPTED_SEEN: seenFile,
        npm_config_registry: address,
        npm_config_fetch_retries: '0',
        // A cache per run: npm keeps what it worked out about an advisory.
        npm_config_cache: mkdtempSync(join(root, 'cache-')),
        npm_config_update_notifier: 'false',
        ...extra,
      },
    })
    child.stdout.resume()
    child.stderr.resume()
    // Not 'close': on Windows a stopped npm leaves a process that keeps stderr open.
    child.on('exit', (status) =>
      resolve({ status, report: existsSync(reportFile) ? readFileSync(reportFile, 'utf8') : '' })
    )
  })
}

describe('audit-tree.mjs', () => {
  test('passes when nothing is known, and asked about every package', async () => {
    advisories = {}
    asked = []
    const { status, report } = await run(project('clean', { dependencies: { a: '1.0.0' }, devDependencies: { b: '1.0.0' } }))
    assert.equal(status, 0)
    assert.equal(report, '### acc (abc): backend\n\nNo known advisories.\n\n')
    assert.deepEqual(asked, [['a'], ['a', 'b']])
  })

  for (const severity of ['high', 'critical']) {
    test(`fails on a ${severity} advisory in what is shipped`, async () => {
      advisories = { '@scope/a': advisory(severity) }
      const { status, report } = await run(project(severity, { dependencies: { '@scope/a': '1.0.0' } }))
      assert.equal(status, 1)
      assert.ok(report.includes(`- **${severity}** in \`@scope/a\`: \`A title\` ${URL_OF_ADVISORY}\n`), report)
    })
  }

  test('lists a moderate advisory in what is shipped, and passes', async () => {
    advisories = { a: advisory('moderate') }
    const { status, report } = await run(project('moderate', { dependencies: { a: '1.0.0' } }))
    assert.equal(status, 0)
    assert.match(report, /below high\*\* \(does not fail\)\n\n- \*\*moderate\*\* in `a`/)
  })

  test('lists a critical advisory in a development package, and passes', async () => {
    advisories = { b: advisory('critical') }
    const { status, report } = await run(project('dev', { dependencies: { a: '1.0.0' }, devDependencies: { b: '1.0.0' } }))
    assert.equal(status, 0)
    assert.match(report, /In development packages only\*\*.*\n\n- \*\*critical\*\* in `b`/)
  })

  test('an accepted advisory passes and is still reported, another in the same package fails', async () => {
    writeFileSync(accepted, 'GHSA-aaaa-bbbb-cccc  # Not reachable: we never call it.\r\n')
    advisories = { a: advisory('critical') }
    const directory = project('accepted', { dependencies: { a: '1.0.0' } })
    const one = await run(directory)
    assert.equal(one.status, 0)
    assert.match(one.report, /\*\*Accepted\*\*.*\n\n- \*\*critical\*\* in `a`/)
    assert.doesNotMatch(one.report, /this fails the audit/)
    assert.equal(readFileSync(seenFile, 'utf8'), 'accepted.txt GHSA-aaaa-bbbb-cccc\n')

    const other = { ...advisory('high'), id: 2, url: 'https://github.com/advisories/GHSA-dddd-eeee-ffff' }
    advisories = { a: [advisory('critical'), other] }
    const two = await run(directory)
    assert.equal(two.status, 1)
    assert.match(two.report, /this fails the audit\*\*\n\n- \*\*high\*\* in `a`.*GHSA-dddd-eeee-ffff\n\n\*\*Accepted/)
  })

  test('an advisory that is not found is not recorded', async () => {
    writeFileSync(accepted, 'GHSA-aaaa-bbbb-cccc # Reason.\n')
    advisories = {}
    assert.equal((await run(project('unseen', { dependencies: { a: '1.0.0' } }))).status, 0)
    assert.ok(!existsSync(seenFile))
  })

  test('an accepted advisory needs an id of the npm database and a reason', async () => {
    advisories = {}
    const directory = project('bad-list', { dependencies: { a: '1.0.0' } })
    const id = 'GHSA-aaaa-bbbb-cccc'
    for (const line of [id, `${id} #`, `${id} no hash`, '* # everything', 'a # a package', 'high # a severity', 'CVE-2026-1 # never matches']) {
      writeFileSync(accepted, `${line}\n`)
      const { status, report } = await run(directory)
      assert.equal(status, 2, line)
      assert.match(report, /could not run/)
    }
    rmSync(accepted)
    assert.equal((await run(directory)).status, 2)
  })

  test('a title cannot leave its code span or its line', async () => {
    advisories = { a: { ...advisory('high', 'x` @someone\n- [x] done'), url: 'https://example.com/@someone' } }
    const { report } = await run(project('hostile', { dependencies: { a: '1.0.0' } }))
    assert.ok(report.includes("`x' @someone - [x] done` `https://example.com/@someone`\n"), report)
  })

  test('an unreachable registry is not clean', async () => {
    const { status, report } = await run(project('unreachable', { dependencies: { a: '1.0.0' } }), 'http://127.0.0.1:9/')
    assert.equal(status, 2)
    assert.match(report, /- \*\*The audit could not run\*\*: `npm audit failed: .*127\.0\.0\.1:9/)
  })

  test('a registry that never answers is not clean', async () => {
    const silent = createServer(() => {})
    await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve))
    const started = Date.now()
    try {
      const { status, report } = await run(
        project('silent', { dependencies: { a: '1.0.0' } }),
        `http://127.0.0.1:${silent.address().port}/`,
        { AUDIT_TIME_LIMIT: '5' }
      )
      assert.equal(status, 2)
      assert.match(report, /could not run\*\*: `npm audit did not finish within 5 seconds`/)
      assert.ok(Date.now() - started < 60000)
    } finally {
      silent.closeAllConnections()
      silent.close()
    }
  })

  test('a lock file that does not have the dependencies is not clean', async () => {
    advisories = {}
    const root = { name: 'fixture', version: '1.0.0', dependencies: { a: '1.0.0' } }
    const cases = {
      'no-packages': {},
      'root-only': { '': root },
      'no-version': { '': root, 'node_modules/a': {} },
      'root-without-it': { '': { name: 'fixture', version: '1.0.0' }, 'node_modules/b': { version: '1.0.0' } },
      'no-packages-field': undefined,
    }
    for (const [name, packages] of Object.entries(cases)) {
      const directory = project(name, { dependencies: { a: '1.0.0' } })
      writeFileSync(join(directory, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages }))
      const { status, report } = await run(directory)
      assert.equal(status, 2, name)
      assert.match(report, /could not run/, name)
    }
    const development = project('dev-missing', { dependencies: { a: '1.0.0' }, devDependencies: { b: '1.0.0' } })
    const lock = JSON.parse(readFileSync(join(development, 'package-lock.json'), 'utf8'))
    delete lock.packages['node_modules/b']
    writeFileSync(join(development, 'package-lock.json'), JSON.stringify(lock))
    const { status, report } = await run(development)
    assert.equal(status, 2)
    assert.match(report, /package-lock\.json has no version of b/)
  })

  test('a component without dependencies passes', async () => {
    advisories = {}
    const { status, report } = await run(project('none', {}))
    assert.equal(status, 0, report)
  })

  test('a crash is not an advisory', async () => {
    advisories = {}
    const { status } = await run(project('crash', { dependencies: { a: '1.0.0' } }), registry, { AUDIT_REPORT_FILE: root })
    assert.equal(status, 2)
  })

  test('a missing lock file or directory is not clean', async () => {
    const directory = join(root, 'no-lock')
    mkdirSync(directory)
    writeFileSync(join(directory, 'package.json'), '{"name":"fixture","version":"1.0.0"}')
    for (const place of [directory, join(root, 'absent')]) {
      const { status, report } = await run(place)
      assert.equal(status, 2)
      assert.match(report, /The audit could not run/)
    }
  })
})
