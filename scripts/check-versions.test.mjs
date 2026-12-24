// Run with: node --test scripts/check-versions.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-versions.mjs')

const FILES = {
  '.gitlab-ci.yml': [
    'test_contracts:',
    '  script:',
    '    - pip install jsonschema==4.26.0 pyyaml==6.0.4',
    '    - pytest contracts',
    '',
    'lint_python:',
    '  script:',
    '    - pip install ruff==0.17.6',
    '',
  ].join('\n'),
  '.github/workflows/ci.yml': '      - run: pip install ruff==0.17.6\n',
  'contracts/requirements.in': '# a comment with foo==1.0\njsonschema==4.26.0\npyyaml==6.0.4\n',
  'scripts/pip-compile.sh': 'PIP_TOOLS_VERSION=7.7.0\n',
  'renovate.json': '{ "constraints": { "pipTools": "==7.7.0" } }\n',
}

// Runs the command on FILES with some of them changed; null leaves a file out.
function run(changes = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-versions-'))
  try {
    for (const [file, text] of Object.entries({ ...FILES, ...changes })) {
      if (text === null) continue
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), text)
    }
    return spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8' })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const replaced = (file, from, to) => ({ [file]: FILES[file].replace(from, to) })

test('equal versions pass', () => {
  const { status, stderr } = run()
  assert.equal(status, 0, stderr)
})

test('CRLF files pass', () => {
  const crlf = Object.fromEntries(
    Object.entries(FILES).map(([file, text]) => [file, text.replaceAll('\n', '\r\n')])
  )
  assert.equal(run(crlf).status, 0)
})

for (const [name, changes, message] of [
  [
    'another version in contracts/requirements.in',
    replaced('contracts/requirements.in', '4.26.0', '4.27.0'),
    /contract tests.*4\.26\.0.*4\.27\.0/s,
  ],
  [
    'a package only in contracts/requirements.in',
    replaced('contracts/requirements.in', 'pyyaml', 'pytest==9.2.0\npyyaml'),
    /contract tests.*pytest==9\.2\.0/s,
  ],
  [
    'another ruff in ci.yml',
    replaced('.github/workflows/ci.yml', '0.17.6', '0.17.7'),
    /ruff.*0\.17\.6.*0\.17\.7/s,
  ],
  [
    'another pip-tools in renovate.json',
    replaced('renovate.json', '7.7.0', '7.7.1'),
    /pip-tools.*7\.7\.0.*7\.7\.1/s,
  ],
  // Nothing found on both sides must not count as equal.
  [
    'no ruff in either file',
    {
      ...replaced('.gitlab-ci.yml', 'ruff==0.17.6', 'ruff'),
      ...replaced('.github/workflows/ci.yml', 'ruff==0.17.6', 'ruff'),
    },
    /ruff.*nothing/s,
  ],
  ['a missing file', { 'scripts/pip-compile.sh': null }, /ENOENT/],
]) {
  test(`${name} fails`, () => {
    const { status, stderr } = run(changes)
    assert.equal(status, 1)
    assert.match(stderr, message)
  })
}
