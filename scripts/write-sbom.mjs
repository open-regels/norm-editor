#!/usr/bin/env node
/*
 * write-sbom.mjs — write the SBOM (CycloneDX) of an npm component to docs/sbom/.
 *
 * Ported from open-regels/lvg 5b3e124. scripts/write-sbom.py does the same for the
 * Python components.
 *
 * A new advisory can concern a version that was released months ago. The file in git
 * says what that version contained; the copy that .github/workflows/sbom.yml uploads
 * is gone after 90 days.
 *
 * Both checks also fail when the file is not the SBOM of that component and version.
 *
 * Usage:
 *   node scripts/write-sbom.mjs --component gui                    # write the file
 *   node scripts/write-sbom.mjs --component gui --check            # exit 1 when it is missing or
 *                                                                  # does not match the lock file
 *   node scripts/write-sbom.mjs --component gui --verify-release   # exit 1 when it is missing,
 *                                                                  # warn when it does not match
 *   node scripts/write-sbom.mjs --component gui --print-path       # print its path only
 *
 * Components: gui, backend
 *
 * The file is docs/sbom/<component>-<version>.cdx.json, with the version in
 * versions.json. It lists the production packages of the lock file; nothing has to be
 * installed. The same lock file and npm version give the same bytes on every machine:
 * the serial number and the time are left out, and everything is sorted.
 *
 * npm lists the whole tree, and this script leaves out what the lock file marks `dev`.
 * `npm sbom --omit=dev` cannot do that: for gui, npm 11.21.3 then also drops vue, quasar
 * and 80 other production packages. A package marked `devOptional` stays: the list may
 * be too long, never too short.
 */

import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// component -> directory with its package-lock.json
const COMPONENT_DIRS = { gui: 'gui', backend: 'backend' }

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
// Not localeCompare: its order depends on the machine.
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// The path from the repository root, with forward slashes on every platform.
export function outputPath(component, versions) {
  if (!Object.hasOwn(COMPONENT_DIRS, component)) {
    throw new Error(
      `unknown component '${component}'; this script knows ${Object.keys(COMPONENT_DIRS).join(' and ')}, ` +
        'scripts/write-sbom.py the Python components',
    )
  }
  const version = versions[component]
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
    throw new Error(`versions.json has no version x.y.z for ${component}: ${JSON.stringify(version)}`)
  }
  return `docs/sbom/${component}-${version}.cdx.json`
}

// name@version of every package in the lock file that is not marked dev.
export function productionRefs(lockfile) {
  const refs = new Set()
  for (const [key, entry] of Object.entries(lockfile.packages ?? {})) {
    if (!key.includes('node_modules/') || entry.dev) continue
    // An alias is installed under another name; `name` is then the real one.
    refs.add(`${entry.name ?? key.split('node_modules/').pop()}@${entry.version}`)
  }
  return refs
}

// npm's document, cut down to the production packages and made the same on every run.
export function normalise(raw, lockfile, component, version) {
  const keep = productionRefs(lockfile)
  const listed = new Set(raw.components.map((c) => c['bom-ref']))
  const missing = [...keep].filter((ref) => !listed.has(ref)).sort(byText)
  if (missing.length > 0) {
    throw new Error(`npm sbom left out ${missing.length} production package(s): ${missing.slice(0, 10).join(', ')}`)
  }

  const oldRoot = raw.metadata.component['bom-ref']
  const root = `${component}@${version}`
  const kept = (ref) => ref === oldRoot || keep.has(ref)
  const renamed = (ref) => (ref === oldRoot ? root : ref)

  const doc = { ...raw, metadata: { ...raw.metadata } }
  delete doc.serialNumber
  delete doc.metadata.timestamp
  // Written here, because npm copies the author of package.json, with an email address.
  doc.metadata.component = { 'bom-ref': root, type: 'application', name: component, version }
  doc.components = raw.components
    .filter((c) => keep.has(c['bom-ref']))
    // npm lists a package once, and can take these notes from a copy that is marked dev.
    .map((c) => ({
      ...c,
      properties: (c.properties ?? []).filter((p) => p.name !== 'cdx:npm:package:development'),
    }))
    .sort((a, b) => byText(a['bom-ref'], b['bom-ref']))
  doc.dependencies = (raw.dependencies ?? [])
    .filter((d) => kept(d.ref))
    .map((d) => ({ ref: renamed(d.ref), dependsOn: (d.dependsOn ?? []).filter(kept).map(renamed).sort(byText) }))
    .sort((a, b) => byText(a.ref, b.ref))
  return doc
}

// Whether a file is what its name says: the SBOM of this component and version.
function isSbomOf(text, component, version) {
  const doc = JSON.parse(text)
  const root = doc.metadata?.component
  return root?.name === component && root.version === version && doc.components?.length > 0
}

// Another npm version alone does not make a file out of date.
export function sameContent(a, b) {
  const comparable = (text) => {
    const doc = JSON.parse(text)
    if (doc.metadata) delete doc.metadata.tools
    return JSON.stringify(doc)
  }
  return comparable(a) === comparable(b)
}

function generate(component, version) {
  const cwd = join(ROOT, COMPONENT_DIRS[component])
  // --package-lock-only: the lock file, not what node_modules happens to hold.
  const output = execSync('npm sbom --package-lock-only --sbom-format cyclonedx', {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const doc = normalise(JSON.parse(output), readJson(join(cwd, 'package-lock.json')), component, version)
  return `${JSON.stringify(doc, null, 2)}\n`
}

function main() {
  const { values } = parseArgs({
    options: {
      component: { type: 'string' },
      check: { type: 'boolean' },
      'verify-release': { type: 'boolean' },
      'print-path': { type: 'boolean' },
    },
  })
  const { component, ...modes } = values
  if (component === undefined) throw new Error('--component <name> is required')
  if (Object.keys(modes).length > 1) throw new Error('give one of --check, --verify-release and --print-path')

  const versions = readJson(join(ROOT, 'versions.json'))
  const path = outputPath(component, versions)
  if (values['print-path']) {
    console.log(path)
    return
  }

  const file = join(ROOT, path)
  const command = `node scripts/write-sbom.mjs --component ${component}`
  const checking = values.check || values['verify-release']
  if (checking && !existsSync(file)) throw new Error(`${path} is missing. Run: ${command}`)

  const current = checking ? readFileSync(file, 'utf8') : ''
  if (checking && !isSbomOf(current, component, versions[component])) {
    throw new Error(`${path} is not the SBOM of ${component} ${versions[component]}. Run: ${command}`)
  }

  const generated = generate(component, versions[component])
  if (!checking) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, generated)
    console.log(`${path}: ${JSON.parse(generated).components.length} packages`)
  } else if (sameContent(current, generated)) {
    console.log(`✅ ${path} matches the lock file`)
  } else if (values.check) {
    throw new Error(`${path} does not match the lock file. Run: ${command}`)
  } else {
    console.log(`::warning::${path} does not match the lock file, which has changed since the SBOM was written`)
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main()
  } catch (error) {
    console.error(`❌ ${error.message}`)
    process.exitCode = 1
  }
}
