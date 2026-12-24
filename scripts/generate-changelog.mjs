#!/usr/bin/env node
/*
 * generate-changelog.mjs — build a JSON changelog from git history for display.
 *
 * Releases are grouped by git tag (newest first). Commits made after the latest
 * tag (all commits if there are no tags) are grouped under the name in the
 * RELEASE file (one line, YYYY.MM.patch): the images are built before the release
 * tag exists. Without that file, or once a tag of that name exists, they are
 * grouped under "Unreleased". Commit subjects are parsed as Conventional Commits
 * (type(scope)!: description) so the UI can group them by type.
 *
 * Usage:
 *   node scripts/generate-changelog.mjs                 # writes ./changelog.json
 *   node scripts/generate-changelog.mjs --out gui/public/changelog.json
 *   node scripts/generate-changelog.mjs --stdout        # print to stdout instead
 *
 * Output shape:
 *   {
 *     "generatedAt": "<iso>",
 *     "build": { "sha": "<commit>", "run": "<number>", "runId": "<id>" } | null,
 *     "versions": { ...current versions.json... },
 *     "releases": [
 *       {
 *         "version": "Unreleased" | "<RELEASE>" | "<tag>",
 *         "date": "<iso>",
 *         "changes": { "feat": [...], "fix": [...], "other": [...], ... },
 *         "commits": [ { hash, shortHash, type, scope, breaking, subject, description, author, date } ]
 *       }
 *     ]
 *   }
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// unit/field separators unlikely to appear in commit text
const FS = '\x1f' // between fields
const RS = '\x1e' // between records

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
}

function readVersions() {
  const f = join(ROOT, 'versions.json')
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}
}

// The commit and the GitHub Actions run this is generated in, or null on a
// developer's machine. The images are built right after it, in the same run.
// Production gets the images of acceptance, so it shows the run that built them.
function readBuild() {
  const { GITHUB_SHA: sha, GITHUB_RUN_NUMBER: run, GITHUB_RUN_ID: runId } = process.env
  if (!sha && !run && !runId) return null
  if (!/^[0-9a-f]{40}$/.test(sha ?? '') || !/^\d+$/.test(run ?? '') || !/^\d+$/.test(runId ?? '')) {
    throw new Error('GITHUB_SHA, GITHUB_RUN_NUMBER and GITHUB_RUN_ID must be set together, as GitHub Actions does')
  }
  return { sha, run, runId }
}

const RELEASE_RE = /^\d{4}\.\d{2}\.\d+$/

// name of the release being built, or null when there is no RELEASE file
function readRelease() {
  const f = join(ROOT, 'RELEASE')
  if (!existsSync(f)) return null
  const release = readFileSync(f, 'utf8').trim()
  if (!RELEASE_RE.test(release)) {
    throw new Error(`RELEASE must be one line YYYY.MM.patch, got ${JSON.stringify(release)}`)
  }
  return release
}

const CONVENTIONAL_RE = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/

function parseCommit(raw) {
  const [hash, author, date, subject, body = ''] = raw.split(FS)
  const m = CONVENTIONAL_RE.exec(subject || '')
  let type = 'other'
  let scope = null
  let breaking = false
  let description = subject
  if (m) {
    type = m[1].toLowerCase()
    scope = m[2] || null
    breaking = m[3] === '!'
    description = m[4]
  }
  if (/BREAKING[ -]CHANGE/.test(body)) breaking = true
  return {
    hash,
    shortHash: hash.slice(0, 7),
    type,
    scope,
    breaking,
    subject,
    description,
    author,
    date,
  }
}

// list commits in a range (or all if range is null), newest first
function commitsInRange(range) {
  const fmt = ['%H', '%an', '%ad', '%s', '%b'].join(FS) + RS
  const args = ['log', `--pretty=format:${fmt}`, '--date=iso-strict']
  if (range) args.push(range)
  const out = git(args)
  return out
    .split(RS)
    .map((r) => r.trim())
    .filter(Boolean)
    .map(parseCommit)
}

function groupByType(commits) {
  const groups = {}
  for (const c of commits) {
    ;(groups[c.type] ||= []).push(c)
  }
  return groups
}

function getTags() {
  // newest first by the date the tag points at
  const out = git(['tag', '--sort=-creatordate']).trim()
  if (!out) return []
  return out.split('\n').map((name) => {
    // date of the tagged commit
    const date = git(['log', '-1', '--format=%ad', '--date=iso-strict', name]).trim()
    return { name, date }
  })
}

function buildReleases() {
  const tags = getTags()
  const releases = []
  // name for the commits no tag covers yet
  const release = readRelease()
  const pending = release && !tags.some((t) => t.name === release) ? release : 'Unreleased'

  if (tags.length === 0) {
    const commits = commitsInRange(null)
    releases.push({
      version: pending,
      date: commits[0]?.date ?? new Date().toISOString(),
      changes: groupByType(commits),
      commits,
    })
    return releases
  }

  // commits after the newest tag => the pending release
  const unreleased = commitsInRange(`${tags[0].name}..HEAD`)
  if (unreleased.length > 0) {
    releases.push({
      version: pending,
      date: unreleased[0].date,
      changes: groupByType(unreleased),
      commits: unreleased,
    })
  }

  // each tag => commits since the previous (older) tag
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]
    const prev = tags[i + 1] // older tag
    const range = prev ? `${prev.name}..${tag.name}` : tag.name
    const commits = commitsInRange(range)
    releases.push({
      version: tag.name,
      date: tag.date,
      changes: groupByType(commits),
      commits,
    })
  }

  return releases
}

// ── main ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2)
const toStdout = args.includes('--stdout')
const outIdx = args.indexOf('--out')
const outPath = outIdx !== -1 ? join(ROOT, args[outIdx + 1]) : join(ROOT, 'changelog.json')

const changelog = {
  generatedAt: new Date().toISOString(),
  build: readBuild(),
  versions: readVersions(),
  releases: buildReleases(),
}

const json = JSON.stringify(changelog, null, 2) + '\n'

if (toStdout) {
  process.stdout.write(json)
} else {
  writeFileSync(outPath, json)
  const total = changelog.releases.reduce((n, r) => n + r.commits.length, 0)
  console.log(`Wrote ${outPath} (${changelog.releases.length} release(s), ${total} commit(s)).`)
}
