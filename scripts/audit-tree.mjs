#!/usr/bin/env node
/*
 * audit-tree.mjs — compares one package-lock.json with the npm advisory database.
 *
 * Ported from open-regels/lvg 5b3e124.
 *
 * It fails on a high or critical advisory in what is shipped (`--omit=dev`), unless
 * npm-audit-accepted.txt has the id of that advisory. Accepted ones, lower ones and
 * those in development packages only are listed. The list is per advisory: `npm audit`
 * reports one entry per affected package, so one advisory in a package that many others
 * need looks like dozens.
 *
 * It reads the lock file only and installs nothing. Texts from the database are written
 * as code, so that they cannot mention anyone or add markup.
 *
 * Usage: node scripts/audit-tree.mjs <label> <directory>
 * AUDIT_REPORT_FILE:   the Markdown section is also appended to this file.
 * NPM_AUDIT_ACCEPTED:  the accepted advisories; npm-audit-accepted.txt next to this
 *                      script when not set.
 * AUDIT_ACCEPTED_SEEN: the accepted ids that were found are appended to this file, for
 *                      unused-accepted.sh.
 * AUDIT_TIME_LIMIT:    seconds that each of the two calls of npm may take; 60 when not set.
 *
 * Exits 0 when nothing fails, 1 on a high or critical advisory in what is shipped that
 * is not accepted, and 2 when the audit could not run, which must never read as clean.
 */

import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const [label, directory] = process.argv.slice(2)
if (!label || !directory) {
  console.error('Usage: node scripts/audit-tree.mjs <label> <directory>')
  process.exit(2)
}

// Without this a crash exits 1, which means "advisory".
process.on('uncaughtException', (err) => {
  console.error(err)
  process.exit(2)
})

const TIME_LIMIT = Number(process.env.AUDIT_TIME_LIMIT || 60)
const FAILING = ['critical', 'high']
const ORDER = [...FAILING, 'moderate', 'low', 'info']
const rank = ({ severity }) => (ORDER.includes(severity) ? ORDER.indexOf(severity) : ORDER.length)

const oneLine = (value) => String(value).replace(/\s+/g, ' ').trim()
const code = (value) => `\`${oneLine(value).replace(/`/g, "'")}\``

function write(lines) {
  const section = [`### ${label}`, '', ...lines, ''].join('\n')
  console.log(section)
  if (process.env.AUDIT_REPORT_FILE) appendFileSync(process.env.AUDIT_REPORT_FILE, `${section}\n`)
}

const ACCEPTED_FILE = process.env.NPM_AUDIT_ACCEPTED || join(import.meta.dirname, 'npm-audit-accepted.txt')
const ID = 'GHSA(?:-[a-z0-9]{4}){3}'

function acceptedIds() {
  let text
  try {
    text = readFileSync(ACCEPTED_FILE, 'utf8')
  } catch (err) {
    throw new Error('the list of accepted advisories is missing', { cause: err })
  }
  return text
    .split(/\r?\n/)
    .filter((line) => !/^\s*(#|$)/.test(line))
    .map((line) => {
      const entry = line.match(new RegExp(`^(${ID})\\s+#\\s*\\S`))
      if (!entry) throw new Error('a line in the list of accepted advisories is not a GHSA id, a # and a reason')
      return entry[1]
    })
}

// npm says nothing about a lock file that lacks packages: it audits those that are there.
// So each direct dependency must have a version in it.
function checkLockFile() {
  const read = (name) => {
    try {
      return JSON.parse(readFileSync(join(directory, name), 'utf8'))
    } catch (err) {
      throw new Error(`${name} is missing or not JSON`, { cause: err })
    }
  }
  const manifest = read('package.json')
  const { packages } = read('package-lock.json')
  if (!packages?.['']) throw new Error('package-lock.json has no packages')
  const names = [manifest, packages['']].flatMap((root) =>
    ['dependencies', 'devDependencies', 'optionalDependencies'].flatMap((field) => Object.keys(root[field] ?? {}))
  )
  const missing = [...new Set(names)].filter((name) => {
    const entry = packages[`node_modules/${name}`]
    return !entry?.version && !entry?.link
  })
  if (missing.length) throw new Error(`package-lock.json has no version of ${missing.join(', ')}`)
}

// npm exits 1 when it finds something and also when it fails, so the report decides.
// A failure is reported as JSON too: an `error` or `message`, and no vulnerabilities.
function audit(...options) {
  let out
  try {
    out = execFileSync('npm', ['audit', '--package-lock-only', '--json', ...options], {
      cwd: directory,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
      shell: process.platform === 'win32',
      timeout: TIME_LIMIT * 1000,
      killSignal: 'SIGKILL',
    })
  } catch (err) {
    if (err.code === 'ETIMEDOUT') {
      throw new Error(`npm audit did not finish within ${TIME_LIMIT} seconds`, { cause: err })
    }
    out = err.stdout || ''
    if (!out) throw new Error(`npm audit gave no report (${err.code ?? `exit ${err.status}`})`, { cause: err })
  }
  let report
  try {
    report = JSON.parse(out)
  } catch (err) {
    throw new Error('npm audit gave a report that is not JSON', { cause: err })
  }
  if (report.error || !report.vulnerabilities || !report.metadata) {
    const why = report.error?.summary || report.message || report.error?.code || 'no reason given'
    throw new Error(`npm audit failed: ${why}`)
  }
  return advisoriesIn(report)
}

function advisoriesIn(report) {
  const found = new Map()
  for (const entry of Object.values(report.vulnerabilities)) {
    for (const via of entry.via) {
      if (typeof via === 'string') continue // affected through another package
      const key = via.url ?? via.title
      const advisory = found.get(key) ?? { ...via, key, packages: new Set() }
      advisory.packages.add(via.name ?? entry.name)
      found.set(key, advisory)
    }
  }
  return [...found.values()].sort((a, b) => rank(a) - rank(b))
}

// Only an address of this form is left as a link.
const idOf = (url) => url?.match(new RegExp(`^https://github\\.com/advisories/(${ID})$`))?.[1]
const link = (url) => (idOf(url) ? url : code(url))

const list = (advisories) =>
  advisories.map(({ severity, title, url, packages }) => {
    const names = [...packages].sort().map(code).join(', ')
    return `- **${oneLine(severity).replace(/\W/g, '')}** in ${names}: ${code(title)} ${url ? link(url) : ''}`.trimEnd()
  })

try {
  const acceptedList = acceptedIds()
  const isAccepted = ({ url }) => acceptedList.includes(idOf(url))
  checkLockFile()
  const shipped = audit('--omit=dev')
  const shippedKeys = new Set(shipped.map(({ key }) => key))
  const development = audit().filter(({ key }) => !shippedKeys.has(key))
  const accepted = [...shipped, ...development].filter(isAccepted)
  const open = shipped.filter((advisory) => !isAccepted(advisory))
  const failing = open.filter(({ severity }) => FAILING.includes(severity))
  const others = open.filter((advisory) => !failing.includes(advisory))
  const developmentOnly = development.filter((advisory) => !isAccepted(advisory))

  const lines = []
  if (failing.length) lines.push('**Shipped, high or critical: this fails the audit**', '', ...list(failing), '')
  if (others.length) lines.push('**Shipped, below high** (does not fail)', '', ...list(others), '')
  if (accepted.length) {
    lines.push('**Accepted** (does not fail; SECURITY-PIPELINE.md has the reason)', '', ...list(accepted), '')
  }
  if (developmentOnly.length) {
    lines.push('**In development packages only** (not shipped, does not fail)', '', ...list(developmentOnly), '')
  }
  if (process.env.AUDIT_ACCEPTED_SEEN && accepted.length) {
    const seen = accepted.map(({ url }) => `${basename(ACCEPTED_FILE)} ${idOf(url)}\n`)
    appendFileSync(process.env.AUDIT_ACCEPTED_SEEN, seen.join(''))
  }
  write(lines.length ? lines.slice(0, -1) : ['No known advisories.'])
  if (failing.length) process.exitCode = 1
} catch (err) {
  write([`- **The audit could not run**: ${code(err.message)}`])
  process.exitCode = 2
}
