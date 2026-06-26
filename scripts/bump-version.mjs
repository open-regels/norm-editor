#!/usr/bin/env node
/*
 * bump-version.mjs — single source of truth for component versions (SemVer).
 *
 * versions.json (repo root) holds one SemVer version per deployable component.
 * This script bumps/sets those versions and syncs them out to:
 *   - <component-dir>/VERSION        (plain-text file, can be COPYed into images)
 *   - <component-dir>/package.json   (the "version" field, for node components)
 *
 * Usage:
 *   node scripts/bump-version.mjs list
 *   node scripts/bump-version.mjs <component> <major|minor|patch>
 *   node scripts/bump-version.mjs <component> set <x.y.z>
 *   node scripts/bump-version.mjs --all <major|minor|patch>
 *   node scripts/bump-version.mjs sync          # rewrite VERSION/package.json from versions.json
 *
 * Components: gui, backend, nlp-api, unwrap-api, wrap-up-api, nginx
 *
 * Examples:
 *   node scripts/bump-version.mjs gui patch          # 0.0.1 -> 0.0.2
 *   node scripts/bump-version.mjs backend minor      # 1.0.0 -> 1.1.0
 *   node scripts/bump-version.mjs nlp-api set 2.0.0
 *   node scripts/bump-version.mjs --all patch
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const VERSIONS_FILE = join(ROOT, 'versions.json')

// component name -> directory (names match the bicep image names)
const COMPONENT_DIRS = {
  gui: 'gui',
  backend: 'backend',
  'nlp-api': 'nlp_api',
  'unwrap-api': 'unwrap_api',
  'wrap-up-api': 'wrap_up_api',
  nginx: 'nginx',
}

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/

function die(msg) {
  console.error(`Error: ${msg}`)
  process.exit(1)
}

function readVersions() {
  if (!existsSync(VERSIONS_FILE)) die(`versions.json not found at ${VERSIONS_FILE}`)
  return JSON.parse(readFileSync(VERSIONS_FILE, 'utf8'))
}

function writeVersions(versions) {
  writeFileSync(VERSIONS_FILE, JSON.stringify(versions, null, 2) + '\n')
}

function bump(version, level) {
  const m = SEMVER_RE.exec(version)
  if (!m) die(`current version "${version}" is not valid SemVer (x.y.z)`)
  let [major, minor, patch] = m.slice(1).map(Number)
  switch (level) {
    case 'major':
      major += 1
      minor = 0
      patch = 0
      break
    case 'minor':
      minor += 1
      patch = 0
      break
    case 'patch':
      patch += 1
      break
    default:
      die(`unknown bump level "${level}" (use major | minor | patch)`)
  }
  return `${major}.${minor}.${patch}`
}

// write VERSION file + sync package.json version for one component
function syncComponent(name, version) {
  const dir = COMPONENT_DIRS[name]
  if (!dir) return
  const compDir = join(ROOT, dir)
  if (!existsSync(compDir)) {
    console.warn(`  ! directory ${dir} not found, skipping file sync for ${name}`)
    return
  }
  // VERSION file
  writeFileSync(join(compDir, 'VERSION'), version + '\n')
  // package.json version (node components)
  const pkgPath = join(compDir, 'package.json')
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    pkg.version = version
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
  }
}

function printList(versions) {
  const width = Math.max(...Object.keys(versions).map((k) => k.length))
  for (const [name, version] of Object.entries(versions)) {
    console.log(`  ${name.padEnd(width)}  ${version}`)
  }
}

// ── main ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2)
const versions = readVersions()

if (args.length === 0 || args[0] === 'list') {
  console.log('Component versions:')
  printList(versions)
  process.exit(0)
}

if (args[0] === 'sync') {
  for (const [name, version] of Object.entries(versions)) syncComponent(name, version)
  console.log('Synced VERSION files and package.json versions from versions.json:')
  printList(versions)
  process.exit(0)
}

if (args[0] === '--all') {
  const level = args[1]
  if (!['major', 'minor', 'patch'].includes(level)) die('usage: --all <major|minor|patch>')
  for (const name of Object.keys(versions)) {
    const next = bump(versions[name], level)
    console.log(`  ${name}: ${versions[name]} -> ${next}`)
    versions[name] = next
    syncComponent(name, next)
  }
  writeVersions(versions)
  console.log('Done.')
  process.exit(0)
}

// single component
const [name, action, explicit] = args
if (!(name in versions)) {
  die(`unknown component "${name}". Known: ${Object.keys(versions).join(', ')}`)
}

let next
if (action === 'set') {
  if (!explicit || !SEMVER_RE.test(explicit)) die('usage: <component> set <x.y.z>')
  next = explicit
} else {
  next = bump(versions[name], action)
}

console.log(`${name}: ${versions[name]} -> ${next}`)
versions[name] = next
writeVersions(versions)
syncComponent(name, next)
console.log('Updated versions.json, VERSION file, and package.json (if present).')
