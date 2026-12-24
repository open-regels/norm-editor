#!/usr/bin/env node
/*
 * check-supply-chain.mjs — checks of the action pins that zizmor does not do.
 *
 * Ported from open-regels/lvg 5b3e124.
 *
 * zizmor checks the format of a pin: `uses:` names a 40-character commit hash. It
 * does not check that the hash is the right one, so a wrong or hostile hash with a
 * plausible "# v7.0.1" comment passes. This script checks:
 *
 *   1. pin-truth: each hash is the commit that the version in its comment points at
 *      on GitHub. Renovate reads and rewrites that comment, and reviewers trust it.
 *   2. register: the Pinned table in SECURITY-PIPELINE.md lists the same actions,
 *      hashes and versions as the workflows. Renovate updates the workflows only.
 *
 * Usage, from the repository root:
 *   node scripts/check-supply-chain.mjs            # needs GitHub, see below
 *   node scripts/check-supply-chain.mjs --offline  # leaves pin-truth out, and says so
 *
 * It reads public tags with GITHUB_TOKEN or GH_TOKEN when set (the workflow's token
 * is enough), otherwise through `gh api`.
 *
 * Exits 0 when everything agrees, 1 when it does not or a check could not run.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const WORKFLOW_DIR = '.github/workflows'
const REGISTER = 'SECURITY-PIPELINE.md'
const FULL_HASH = /^[0-9a-f]{40}$/
const offline = process.argv.includes('--offline')

const findings = []
const fail = (check, detail) => findings.push(`[${check}] ${detail}`)
const short = (hash) => `${hash.slice(0, 12)}…`

// Every `uses:` in the workflows, with its hash and the version in its comment.
// Actions of this repository itself (./path) have no version.
function collectPins() {
  const pins = []
  for (const file of readdirSync(WORKFLOW_DIR).filter((f) => /\.ya?ml$/.test(f))) {
    readFileSync(join(WORKFLOW_DIR, file), 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        const uses = line.match(/^\s*(?:-\s*)?uses:\s*["']?([^\s"'#]+)["']?(?:\s*#\s*(\S+))?/)
        if (!uses || uses[1].startsWith('./')) return
        const where = `${file}:${i + 1}`
        const [action, ref] = uses[1].split('@')
        if (!ref) fail('format', `${where}: ${action} has no "@" ref`)
        else pins.push({ where, action, ref, version: uses[2] ?? null })
      })
  }
  return pins
}

function checkFormat(pins) {
  for (const { where, action, ref, version } of pins) {
    if (!FULL_HASH.test(ref)) {
      fail('format', `${where}: ${action}@${ref} is not a 40-character commit hash`)
    } else if (!version) {
      fail('format', `${where}: ${action}@${short(ref)} has no trailing "# version" comment`)
    }
  }
}

// The rows of the Pinned table that name an action (owner/repository).
// | dependency | pin | version | maintained by |
function readRegister() {
  const rows = []
  for (const line of readFileSync(REGISTER, 'utf8').split(/\r?\n/)) {
    const cells = line.split('|').map((cell) => cell.replace(/`/g, '').trim())
    if (cells[0] !== '' || cells.length < 6) continue
    const [, action, ref, version] = cells
    if (/^[\w.-]+\/[\w.-]+$/.test(action)) rows.push({ action, ref, version })
  }
  return rows
}

function checkRegister(pins) {
  let rows
  try {
    rows = readRegister()
  } catch (err) {
    fail('register', `${REGISTER} not found or not readable: ${err.code}`)
    return
  }
  // An action can be pinned at two hashes during an update; each needs its own row.
  const used = new Set()
  for (const { where, action, ref, version } of pins) {
    const listed = rows.filter((row) => row.action === action)
    const row = listed.find((candidate) => candidate.ref === ref)
    if (listed.length === 0) {
      fail('register', `${where}: ${action} is absent from the Pinned table in ${REGISTER}`)
    } else if (!row) {
      const refs = listed.map((r) => `${short(r.ref)} (${r.version})`).join(', ')
      fail('register', `${where}: ${action} is pinned at ${short(ref)}, but ${REGISTER} records only ${refs}`)
    } else if (version && version !== row.version) {
      fail('register', `${where}: ${action}: the versions do not agree: ${version}, and ${row.version} in ${REGISTER}`)
    }
    if (row) used.add(row)
  }
  for (const row of rows.filter((r) => !used.has(r))) {
    fail('register', `${REGISTER} lists ${row.action} at ${short(row.ref)} (${row.version}), which no workflow uses`)
  }
}

// null when GitHub answers 404; every other failure throws.
async function api(path) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (!token) {
    try {
      return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
    } catch (err) {
      const message = String(err.stderr || err.message).trim()
      if (/HTTP 404/.test(message)) return null
      throw new Error(message.split('\n')[0], { cause: err })
    }
  }
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'check-supply-chain',
      authorization: `Bearer ${token}`,
    },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`)
  return res.json()
}

// The commit a tag points at, through the tag object when it is annotated.
async function resolveTag(action, version) {
  const ref = await api(`repos/${action}/git/ref/tags/${encodeURIComponent(version)}`)
  if (ref?.object.type !== 'tag') return ref?.object.sha ?? null
  const tag = await api(`repos/${action}/git/tags/${ref.object.sha}`)
  return tag?.object.sha ?? null
}

async function checkPinTruth(pins) {
  const unique = new Map(pins.map((pin) => [`${pin.action}@${pin.ref}#${pin.version}`, pin]))
  for (const { action, ref, version } of unique.values()) {
    if (!FULL_HASH.test(ref) || !version) continue // checkFormat reports these
    try {
      const actual = await resolveTag(action, version)
      if (actual === null) {
        fail('pin-truth', `${action}: tag ${version} does not exist on GitHub`)
      } else if (actual !== ref) {
        fail('pin-truth', `${action}: ${version} resolves to ${short(actual)}, but the workflows pin ${short(ref)}`)
      }
    } catch (err) {
      fail('pin-truth', `${action} ${version}: API error, not checked: ${err.message}`)
    }
  }
}

const pins = collectPins()
if (pins.length === 0) fail('format', `No "uses:" references found in ${WORKFLOW_DIR}`)
checkFormat(pins)
checkRegister(pins)
if (offline) console.log('--offline: the hashes were NOT compared with GitHub')
else await checkPinTruth(pins)

if (findings.length === 0) {
  console.log(`✅ ${pins.length} action references agree with ${REGISTER}${offline ? '' : ' and GitHub'}`)
} else {
  for (const finding of findings) console.error(`❌ ${finding}`)
  console.error('Correct the pin, its comment or the register; do not silence the check.')
  process.exitCode = 1
}
