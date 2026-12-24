#!/usr/bin/env node
/*
 * check-versions.mjs — fail when a version written in two files differs.
 *
 * GitLab CI installs the contract tests' packages and ruff from versions of its
 * own in .gitlab-ci.yml, and nothing updates that file automatically. The version
 * of pip-tools is in scripts/pip-compile.sh and, for Renovate, in renovate.json.
 *
 * Usage, from the repository root: node scripts/check-versions.mjs
 */

import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(file, 'utf8')

// Every "name==version" in the text, comments left out, sorted.
const pins = (text) =>
  (text.replace(/#.*/g, '').match(/[\w.-]+==[\w.]+/g) ?? []).sort().join(' ')

// The part of .gitlab-ci.yml from "test_contracts:" up to the next line that is
// not indented.
const gitlabContracts =
  read('.gitlab-ci.yml').match(/^test_contracts:\r?\n((?:[ \t].*(?:\r?\n|$))+)/m)?.[1] ?? ''

// The versions of one package, each once.
const versionsOf = (name, text) => {
  const found = pins(text).split(' ').filter((pin) => pin.startsWith(`${name}==`))
  return [...new Set(found)].join(' ')
}

const pairs = [
  {
    what: 'contract tests',
    '.gitlab-ci.yml (test_contracts)': pins(gitlabContracts),
    'contracts/requirements.in': pins(read('contracts/requirements.in')),
  },
  {
    what: 'ruff',
    '.gitlab-ci.yml': versionsOf('ruff', read('.gitlab-ci.yml')),
    '.github/workflows/ci.yml': versionsOf('ruff', read('.github/workflows/ci.yml')),
  },
  {
    what: 'pip-tools',
    'scripts/pip-compile.sh': read('scripts/pip-compile.sh').match(/^PIP_TOOLS_VERSION=([\w.]+)/m)?.[1] ?? '',
    'renovate.json (constraints.pipTools)':
      JSON.parse(read('renovate.json')).constraints?.pipTools?.replace(/^==/, '') ?? '',
  },
]

for (const { what, ...places } of pairs) {
  const [a, b] = Object.values(places)
  // Two empty values are equal, but mean this script no longer finds the versions.
  if (a !== '' && a === b) {
    console.log(`✅ ${what}: ${a}`)
    continue
  }
  process.exitCode = 1
  console.error(`❌ ${what}: the versions differ or were not found`)
  for (const [place, value] of Object.entries(places)) {
    console.error(`   ${place}: ${value || 'nothing'}`)
  }
}
