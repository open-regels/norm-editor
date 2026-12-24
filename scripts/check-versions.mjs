#!/usr/bin/env node
/*
 * check-versions.mjs — fail when a version written in two files differs.
 *
 * The version of pip-tools is in scripts/pip-compile.sh, for people and the audit
 * job, and in renovate.json, for Renovate itself.
 *
 * Usage, from the repository root: node scripts/check-versions.mjs
 */

import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(file, 'utf8')

const places = {
  'scripts/pip-compile.sh': read('scripts/pip-compile.sh').match(/^PIP_TOOLS_VERSION=([\w.]+)/m)?.[1] ?? '',
  'renovate.json (constraints.pipTools)':
    JSON.parse(read('renovate.json')).constraints?.pipTools?.replace(/^==/, '') ?? '',
}

const [a, b] = Object.values(places)
// Two empty values are equal, but mean this script no longer finds the versions.
if (a !== '' && a === b) {
  console.log(`✅ pip-tools: ${a}`)
} else {
  process.exitCode = 1
  console.error('❌ pip-tools: the versions differ or were not found')
  for (const [place, value] of Object.entries(places)) {
    console.error(`   ${place}: ${value || 'nothing'}`)
  }
}
