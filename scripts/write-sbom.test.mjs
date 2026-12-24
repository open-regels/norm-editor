// Run with: node --test scripts/write-sbom.test.mjs
// Ported from open-regels/lvg 5b3e124. The last tests run npm on a small lock file; that
// needs no network.
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalise, outputPath, productionRefs, sameContent } from './write-sbom.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'write-sbom.mjs')

describe('outputPath', () => {
  test('has the component and its version', () => {
    assert.equal(outputPath('gui', { gui: '0.6.0' }), 'docs/sbom/gui-0.6.0.cdx.json')
  })

  test('refuses another component', () => {
    assert.throws(() => outputPath('nope', { gui: '0.6.0' }), /unknown component/)
    assert.throws(() => outputPath('rdf-api', { 'rdf-api': '1.0.0' }), /unknown component.*write-sbom\.py/)
    assert.throws(() => outputPath('toString', {}), /unknown component/)
  })

  test('refuses a missing or malformed version', () => {
    assert.throws(() => outputPath('gui', {}), /no version/)
    assert.throws(() => outputPath('gui', { gui: '../../x' }), /no version/)
  })
})

const component = (name, version, properties = []) => ({
  'bom-ref': `${name}@${version}`,
  type: 'library',
  name,
  version,
  properties,
})
const DEVELOPMENT = { name: 'cdx:npm:package:development', value: 'true' }

// What npm gives, cut down.
const raw = () => ({
  bomFormat: 'CycloneDX',
  serialNumber: 'urn:uuid:11111111-1111-1111-1111-111111111111',
  metadata: {
    timestamp: '2026-12-24T10:00:00.000Z',
    tools: [{ vendor: 'npm', name: 'cli', version: '11.21.3' }],
    component: { 'bom-ref': 'app@1.0.0', name: 'app', author: 'Some One <some.one@example.org>' },
  },
  components: [
    component('vue', '3.5.0'),
    component('vitest', '5.0.1', [DEVELOPMENT]),
    component('ms', '2.1.3', [DEVELOPMENT]),
    component('ms', '2.0.0', [DEVELOPMENT]),
    component('fsevents', '2.3.3'),
    component('@vue/shared', '3.5.0'),
  ],
  dependencies: [
    { ref: 'vue@3.5.0', dependsOn: ['ms@2.1.3', '@vue/shared@3.5.0'] },
    { ref: 'vitest@5.0.1', dependsOn: ['ms@2.0.0'] },
    { ref: 'app@1.0.0', dependsOn: ['vue@3.5.0', 'vitest@5.0.1'] },
    { ref: '@vue/shared@3.5.0', dependsOn: [] },
  ],
})
const lockfile = {
  lockfileVersion: 3,
  packages: {
    '': { name: 'app', version: '1.0.0' },
    'node_modules/vue': { version: '3.5.0' },
    'node_modules/@vue/shared': { version: '3.5.0' },
    'node_modules/vitest': { version: '5.0.1', dev: true },
    // One name at two versions: the production copy stays, the other goes.
    'node_modules/ms': { version: '2.1.3' },
    'node_modules/vitest/node_modules/ms': { version: '2.0.0', dev: true },
    // For development, or an optional peer of something that ships.
    'node_modules/fsevents': { version: '2.3.3', devOptional: true },
  },
}
const PRODUCTION = ['@vue/shared@3.5.0', 'fsevents@2.3.3', 'ms@2.1.3', 'vue@3.5.0']

describe('productionRefs', () => {
  test('has every package that is not marked dev', () => {
    assert.deepEqual([...productionRefs(lockfile)].sort(), PRODUCTION)
  })

  test('uses the real name of an alias', () => {
    const packages = { 'node_modules/old-ms': { name: 'ms', version: '2.0.0' } }
    assert.deepEqual([...productionRefs({ packages })], ['ms@2.0.0'])
  })
})

describe('normalise', () => {
  const doc = normalise(raw(), lockfile, 'gui', '0.6.0')

  test('keeps the production packages, sorted', () => {
    assert.deepEqual(
      doc.components.map((c) => c['bom-ref']),
      PRODUCTION,
    )
  })

  test('keeps the production part of the graph, sorted, under the new root', () => {
    assert.deepEqual(doc.dependencies, [
      { ref: '@vue/shared@3.5.0', dependsOn: [] },
      { ref: 'gui@0.6.0', dependsOn: ['vue@3.5.0'] },
      { ref: 'vue@3.5.0', dependsOn: ['@vue/shared@3.5.0', 'ms@2.1.3'] },
    ])
  })

  test('has no serial number, time, author or development mark', () => {
    assert.doesNotMatch(JSON.stringify(doc), /serialNumber|timestamp|example\.org|package:development/)
  })

  test('names the component and its version, not those of package.json', () => {
    assert.deepEqual(doc.metadata.component, {
      'bom-ref': 'gui@0.6.0',
      type: 'application',
      name: 'gui',
      version: '0.6.0',
    })
  })

  test('fails when npm leaves out a production package', () => {
    const cut = raw()
    cut.components.shift()
    assert.throws(() => normalise(cut, lockfile, 'gui', '0.6.0'), /left out 1 .*vue@3\.5\.0/)
  })
})

test('sameContent ignores the version of npm, and nothing else', () => {
  const text = (change) => {
    const doc = raw()
    change?.(doc)
    return JSON.stringify(doc)
  }
  assert.ok(sameContent(text(), text((doc) => (doc.metadata.tools[0].version = '12.0.0'))))
  assert.ok(!sameContent(text(), text((doc) => (doc.components[0].version = '3.5.1'))))
})

describe('the command', () => {
  const roots = []
  after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })))

  // A repository with one component, gui, whose package.json has another version than
  // versions.json.
  function repo() {
    const root = mkdtempSync(join(tmpdir(), 'write-sbom-'))
    roots.push(root)
    mkdirSync(join(root, 'scripts'))
    mkdirSync(join(root, 'gui'))
    cpSync(SCRIPT, join(root, 'scripts/write-sbom.mjs'))
    writeFileSync(join(root, 'versions.json'), '{ "gui": "0.6.0" }')
    const manifest = { name: 'app', version: '0.1.0', dependencies: { ms: '2.1.3' } }
    writeFileSync(join(root, 'gui/package.json'), JSON.stringify(manifest))
    writeLock(root, '2.1.3')
    return root
  }

  function writeLock(root, version) {
    const packages = {
      '': { name: 'app', version: '0.1.0', dependencies: { ms: version } },
      'node_modules/ms': { version, resolved: `https://registry.npmjs.org/ms/-/ms-${version}.tgz` },
    }
    const text = JSON.stringify({ name: 'app', version: '0.1.0', lockfileVersion: 3, packages })
    writeFileSync(join(root, 'gui/package-lock.json'), text)
    const manifest = { name: 'app', version: '0.1.0', dependencies: { ms: version } }
    writeFileSync(join(root, 'gui/package.json'), JSON.stringify(manifest))
  }

  const run = (root, ...args) =>
    spawnSync(process.execPath, [join(root, 'scripts/write-sbom.mjs'), ...args], { encoding: 'utf8' })
  const FILE = 'docs/sbom/gui-0.6.0.cdx.json'

  test('writes the same bytes twice, and then --check passes', () => {
    const root = repo()
    assert.equal(run(root, '--component', 'gui').status, 0)
    const first = readFileSync(join(root, FILE), 'utf8')
    assert.equal(run(root, '--component', 'gui').status, 0)
    assert.equal(readFileSync(join(root, FILE), 'utf8'), first)
    assert.match(first, /"ms@2\.1\.3"/)
    assert.doesNotMatch(first, /\r/)
    const { status, stderr } = run(root, '--component', 'gui', '--check')
    assert.equal(status, 0, stderr)
  })

  test('a missing file fails both checks', () => {
    const root = repo()
    for (const mode of ['--check', '--verify-release']) {
      const { status, stderr } = run(root, '--component', 'gui', mode)
      assert.equal(status, 1)
      assert.match(stderr, /gui-0\.6\.0\.cdx\.json is missing/)
    }
  })

  test('a changed lock file fails --check and is a warning for --verify-release', () => {
    const root = repo()
    run(root, '--component', 'gui')
    writeLock(root, '2.1.2')
    const check = run(root, '--component', 'gui', '--check')
    assert.equal(check.status, 1)
    assert.match(check.stderr, /does not match the lock file/)
    const verify = run(root, '--component', 'gui', '--verify-release')
    assert.equal(verify.status, 0, verify.stderr)
    assert.match(verify.stdout, /^::warning::.*does not match the lock file/)
  })

  for (const [name, change] of [
    ['an empty document', () => ({})],
    ['the file of another component', (doc) => ((doc.metadata.component.name = 'backend'), doc)],
    ['the file of another version', (doc) => ((doc.metadata.component.version = '0.5.0'), doc)],
    ['a file without packages', (doc) => ({ ...doc, components: [] })],
  ]) {
    test(`${name} fails both checks`, () => {
      const root = repo()
      run(root, '--component', 'gui')
      const doc = JSON.parse(readFileSync(join(root, FILE), 'utf8'))
      writeFileSync(join(root, FILE), JSON.stringify(change(doc)))
      for (const mode of ['--check', '--verify-release']) {
        const { status, stderr } = run(root, '--component', 'gui', mode)
        assert.equal(status, 1)
        assert.match(stderr, /is not the SBOM of gui 0\.6\.0/)
      }
    })
  }

  test('--print-path prints the path and writes nothing', () => {
    const root = repo()
    const { status, stdout } = run(root, '--component', 'gui', '--print-path')
    assert.equal(status, 0)
    assert.equal(stdout, `${FILE}\n`)
    assert.ok(!existsSync(join(root, 'docs')))
  })

  for (const args of [
    [],
    ['--component', 'nope'],
    ['--component', 'gui', '--chek'],
    ['--component', 'gui', '--check', '--print-path'],
  ]) {
    test(`refuses '${args.join(' ')}' and writes nothing`, () => {
      const root = repo()
      assert.equal(run(root, ...args).status, 1)
      assert.ok(!existsSync(join(root, 'docs')))
    })
  }
})
