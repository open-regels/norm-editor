// Run with: node --test scripts/audit-requirements.test.mjs
// Needs jq. A stand-in for pip-audit gives the reports, in the format of 2.10.1.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'audit-requirements.sh')
const root = mkdtempSync(join(tmpdir(), 'audit-requirements-test-'))
after(() => rmSync(root, { recursive: true, force: true }))

// Prints <requirements file>.json and exits with the number in <requirements file>.exit.
// With <requirements file>.hang it first waits for an answer from the address in there.
const bin = join(root, 'bin')
mkdirSync(bin)
writeFileSync(
  join(bin, 'pip-audit'),
  `#!/bin/sh
while [ "$1" != --requirement ]; do shift; done
[ ! -f "$2.hang" ] || exec curl --silent "$(cat "$2.hang")"
[ ! -f "$2.json" ] || cat "$2.json"
exit "$(cat "$2.exit")"
`,
  { mode: 0o755 }
)

const reportFile = join(root, 'report.md')
const accepted = join(root, 'accepted.txt').replaceAll('\\', '/')
const seenFile = join(root, 'seen.txt')
const seen = () => (existsSync(seenFile) ? readFileSync(seenFile, 'utf8').replaceAll('\r', '') : '')
beforeEach(() => {
  rmSync(reportFile, { force: true })
  rmSync(seenFile, { force: true })
  writeFileSync(accepted, '# none\n')
})

// packages: name -> advisories of that package, or null for one that was skipped.
function requirements(name, packages, { exit, json, pins } = {}) {
  const names = Object.keys(packages)
  writeFileSync(join(root, name), (pins ?? names).map((n) => `${n}==1.0 \\\n    --hash=sha256:0\n`).join(''))
  const dependencies = names.map((n) =>
    packages[n] === null ? { name: n, skip_reason: 'not found on PyPI' } : { name: n, version: '1.0', vulns: packages[n] }
  )
  const found = Object.values(packages).some((vulns) => vulns?.length)
  writeFileSync(join(root, `${name}.json`), json ?? JSON.stringify({ dependencies, fixes: [] }))
  writeFileSync(join(root, `${name}.exit`), String(exit ?? (found ? 1 : 0)))
  return name
}

const vuln = (id, extra) => ({ id, fix_versions: ['1.1'], aliases: [], description: 'x', ...extra })

// jq writes carriage returns on Windows.
function run(...files) {
  return runWith({}, ...files)
}

function runWith(extra, ...files) {
  const { status, stderr } = spawnSync('sh', [SCRIPT, 'acc (abc): rdf_api', ...files], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, AUDIT_REPORT_FILE: reportFile, PIP_AUDIT_ACCEPTED: accepted, AUDIT_ACCEPTED_SEEN: seenFile, ...extra },
  })
  return { status, stderr, report: existsSync(reportFile) ? readFileSync(reportFile, 'utf8').replaceAll('\r', '') : '' }
}

describe('audit-requirements.sh', () => {
  test('passes when nothing is known', () => {
    const { status, report, stderr } = run(requirements('r.txt', { a: [] }), '--development', requirements('dev.txt', { a: [], b: [] }))
    assert.equal(status, 0, stderr)
    assert.equal(report, '### acc (abc): rdf_api\n\nNo known advisories.\n\n')
  })

  test('fails on an advisory, and names the versions, files and fixes', () => {
    const a = [vuln('PYSEC-1-1'), vuln('CVE-1-2', { fix_versions: [] })]
    const { status, report } = run(requirements('r.txt', { a }), '--development', requirements('dev.txt', { a, b: [] }))
    assert.equal(status, 1)
    assert.ok(
      report.includes('- `a` `1.0` in `dev.txt` and `r.txt`: `CVE-1-2` (no fixed version), `PYSEC-1-1` (fixed in `1.1`)\n'),
      report
    )
  })

  const DEVELOPMENT = /\*\*In development requirements only\*\* \(not shipped, does not fail\)\n\n/
  test('lists an advisory in the development requirements only, and passes', () => {
    const dev = requirements('dev.txt', { a: [], b: [vuln('PYSEC-1-1')] })
    const { status, report } = run(requirements('r.txt', { a: [] }), '--development', dev)
    assert.equal(status, 0)
    assert.match(report, DEVELOPMENT)
    assert.ok(report.includes('- `b` `1.0` in `dev.txt`: `PYSEC-1-1` (fixed in `1.1`)\n'), report)
    assert.doesNotMatch(report, /this fails the audit/)
  })

  test('a component that ships nothing only has development requirements', () => {
    const { status, report } = run('--development', requirements('dev.txt', { a: [vuln('PYSEC-1-1')] }))
    assert.equal(status, 0)
    assert.match(report, DEVELOPMENT)
  })

  test('judges the shipped version by itself when the development version differs', () => {
    const at = (version, vulns) => ({ json: JSON.stringify({ dependencies: [{ name: 'a', version, vulns }] }), exit: vulns.length ? 1 : 0 })
    const old = [vuln('PYSEC-1-1')]
    const newInDevelopment = run(requirements('r.txt', { a: [] }, at('1.0', old)), '--development', requirements('dev.txt', { a: [] }, at('2.0', [])))
    assert.equal(newInDevelopment.status, 1)
    const oldInDevelopment = run(requirements('r.txt', { a: [] }, at('2.0', [])), '--development', requirements('dev.txt', { a: [] }, at('1.0', old)))
    assert.equal(oldInDevelopment.status, 0)
    assert.ok(oldInDevelopment.report.includes('- `a` `1.0` in `dev.txt`: `PYSEC-1-1`'), oldInDevelopment.report)
  })

  test('shipped and development findings get a heading each', () => {
    const { status, report } = run(
      requirements('r.txt', { a: [vuln('PYSEC-1-1')] }),
      '--development',
      requirements('dev.txt', { a: [vuln('PYSEC-1-1')], b: [vuln('PYSEC-1-2')] })
    )
    assert.equal(status, 1)
    assert.match(report, /this fails the audit\*\*\n\n- `a` .*\n\n\*\*In development requirements only\*\*.*\n\n- `b` /)
  })

  test('records which accepted advisories it found, by the id in the list', () => {
    writeFileSync(accepted, 'GHSA-aaaa-bbbb-cccc # Reason one.\nPYSEC-9-9 # Reason two.\nCVE-1-3 # Reason three.\n')
    const shipped = requirements('r.txt', { a: [vuln('PYSEC-1-1', { aliases: ['GHSA-aaaa-bbbb-cccc'] })] })
    assert.equal(run(shipped, '--development', requirements('dev.txt', { b: [vuln('CVE-1-3')] })).status, 0)
    assert.deepEqual(seen().trim().split('\n').sort(), ['accepted.txt CVE-1-3', 'accepted.txt GHSA-aaaa-bbbb-cccc'])
  })

  test('an accepted advisory passes, by its id or an alias, and is still reported', () => {
    writeFileSync(accepted, 'GHSA-aaaa-bbbb-cccc  # Not reachable: we never call it.\r\n')
    const known = vuln('PYSEC-1-1', { aliases: ['GHSA-aaaa-bbbb-cccc', 'CVE-1-9'] })
    const first = run(requirements('r.txt', { a: [known] }))
    assert.equal(first.status, 0)
    assert.match(first.report, /\*\*Accepted\*\*.*\n\n- `a` `1.0` in `r.txt`: `PYSEC-1-1`, also `CVE-1-9`, `GHSA-aaaa-bbbb-cccc` \(fixed in `1.1`\)/)
    assert.equal(run(requirements('r.txt', { a: [known, vuln('PYSEC-1-2')] })).status, 1)
  })

  test('an accepted advisory needs a reason', () => {
    for (const line of ['PYSEC-1-1', 'PYSEC-1-1 #', 'PYSEC-1-1 no hash', '* # everything']) {
      writeFileSync(accepted, `${line}\n`)
      const { status, report } = run(requirements('r.txt', { a: [vuln('PYSEC-1-1')] }))
      assert.equal(status, 2, line)
      assert.match(report, /could not run/)
    }
  })

  const notClean = {
    'no report, as when PyPI is unreachable': () => requirements('r.txt', { a: [] }, { json: '', exit: 1 }),
    'a report that is not JSON': () => requirements('r.txt', { a: [] }, { json: 'oops', exit: 0 }),
    'a clean report with an unexpected exit code': () => requirements('r.txt', { a: [] }, { exit: 3 }),
    'a skipped package': () => requirements('r.txt', { a: [], b: null }),
    'a package missing from the report': () => requirements('r.txt', { a: [] }, { pins: ['a', 'b'] }),
    'a requirements file without versions': () => requirements('r.txt', {}),
    'a missing requirements file': () => 'absent.txt',
  }
  for (const [what, prepare] of Object.entries(notClean)) {
    test(`could not run: ${what}`, () => {
      const file = prepare()
      for (const args of [[file], ['--development', file]]) {
        rmSync(reportFile, { force: true })
        const { status, report } = run(...args)
        assert.equal(status, 2)
        assert.match(report, /- \*\*The audit could not run\*\*: `/)
      }
    })
  }

  test('could not run: a pip-audit that gets no answer', async () => {
    // This test waits in spawnSync, so the server accepts connections and never answers.
    const server = createServer()
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const file = requirements('hang.txt', { a: [] })
      writeFileSync(join(root, `${file}.hang`), `http://127.0.0.1:${server.address().port}/`)
      const started = Date.now()
      const { status, report } = runWith({ AUDIT_TIME_LIMIT: '2' }, file)
      assert.equal(status, 2)
      assert.match(report, /could not run\*\*: `pip-audit did not finish within 2 seconds for hang.txt`/)
      assert.ok(Date.now() - started < 60000)
    } finally {
      server.close()
    }
  })

  test('without a requirements file it does not run', () => {
    assert.equal(run().status, 2)
    assert.equal(run('--development').status, 2)
  })

  test('a missing list of accepted advisories is not clean', () => {
    rmSync(accepted)
    assert.equal(run(requirements('r.txt', { a: [] })).status, 2)
  })
})
