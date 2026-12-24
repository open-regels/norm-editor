// Run with: node --test scripts/check-supply-chain.test.mjs
// --offline: no network. Resolving the hashes on GitHub is tested with a fetch
// that is replaced through --import.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-supply-chain.mjs')
const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1'
const OTHER = '6d4fd22b20465ccc0f7354476588e8df7c9ca0e0'

const WORKFLOW = `jobs:\n  a:\n    steps:\n      - uses: actions/checkout@${SHA} # v7.0.1\n`
const row = (pin, version = 'v7.0.1', name = '`actions/checkout`') =>
  `| ${name} | \`${pin}\` | ${version} | Renovate |\n`
const REGISTER = `| Dependency | Pin | Version | Maintained by |\n| --- | --- | --- | --- |\n${row(SHA)}`

function run({ workflow = WORKFLOW, register = REGISTER, tag } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-supply-chain-'))
  try {
    mkdirSync(join(root, '.github/workflows'), { recursive: true })
    if (workflow !== null) writeFileSync(join(root, '.github/workflows/ci.yml'), workflow)
    if (register !== null) writeFileSync(join(root, 'SECURITY-PIPELINE.md'), register)
    const args = [SCRIPT]
    if (tag === undefined) {
      args.push('--offline')
    } else {
      const stub = `globalThis.fetch = async () => new Response(${JSON.stringify(JSON.stringify(tag.body))}, { status: ${tag.status} })`
      args.unshift('--import', `data:text/javascript,${encodeURIComponent(stub)}`)
    }
    return spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_TOKEN: 'none' },
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('workflows and register that agree pass', () => {
  const { status, stderr } = run()
  assert.equal(status, 0, stderr)
})

for (const [name, input, message] of [
  ['another digest in the register', { register: REGISTER.replace(SHA, OTHER) }, /records only/],
  ['an empty pin in the register', { register: REGISTER.replace(SHA, '') }, /records only/],
  ['a shortened pin in the register', { register: REGISTER.replace(SHA, SHA.slice(0, 7)) }, /records only/],
  ['another version in the register', { register: REGISTER.replace('v7.0.1', 'v7.0.0') }, /versions do not/],
  ['an action the register lacks', { register: REGISTER.replace('actions/checkout', 'actions/cache') }, /absent from/],
  ['a register row no workflow uses', { register: REGISTER + row(OTHER, 'v1.0.0', '`actions/cache`') }, /no workflow uses/],
  ['a missing register', { register: null }, /not found/],
  ['a tag instead of a hash', { workflow: WORKFLOW.replace(SHA, 'v7') }, /not a 40-character/],
  ['no version comment', { workflow: WORKFLOW.replace(' # v7.0.1', '') }, /no trailing/],
  ['an action without any ref', { workflow: `${WORKFLOW}      - uses: actions/cache\n` }, /no "@" ref/],
  ['no workflows', { workflow: null }, /No "uses:"/],
]) {
  test(`${name} fails`, () => {
    const { status, stderr } = run(input)
    assert.equal(status, 1)
    assert.match(stderr, message)
  })
}

const commit = (sha) => ({ status: 200, body: { object: { type: 'commit', sha } } })

test('a hash the tag points at passes', () => {
  const { status, stderr } = run({ tag: commit(SHA) })
  assert.equal(status, 0, stderr)
})

for (const [name, tag, message] of [
  ['a tag on another commit', commit(OTHER), /resolves to/],
  ['a tag that does not exist', { status: 404, body: {} }, /does not exist/],
  ['an API that refuses', { status: 403, body: {} }, /API error/],
]) {
  test(`${name} fails`, () => {
    const { status, stderr } = run({ tag })
    assert.equal(status, 1)
    assert.match(stderr, message)
  })
}
