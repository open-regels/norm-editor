#!/usr/bin/env node
/*
 * check-versions.mjs — fail when a version written in two files differs.
 *
 * The version of pip-tools is in scripts/pip-compile.sh, for people and the audit
 * job, and in renovate.json, for Renovate itself. That of cyclonedx-bom is in
 * scripts/write-sbom.py, for people, and in .github/workflows/sbom.yml.
 *
 * Usage, from the repository root: node scripts/check-versions.mjs
 */

import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(file, 'utf8')

const tools = {
  'pip-tools': {
    'scripts/pip-compile.sh': read('scripts/pip-compile.sh').match(/^PIP_TOOLS_VERSION=([\w.]+)/m)?.[1] ?? '',
    'renovate.json (constraints.pipTools)':
      JSON.parse(read('renovate.json')).constraints?.pipTools?.replace(/^==/, '') ?? '',
  },
  'cyclonedx-bom': {
    'scripts/write-sbom.py': read('scripts/write-sbom.py').match(/^TOOL = "cyclonedx-bom==([\w.]+)"/m)?.[1] ?? '',
    '.github/workflows/sbom.yml':
      read('.github/workflows/sbom.yml').match(/pip install cyclonedx-bom==([\w.]+)/)?.[1] ?? '',
  },
}

for (const [tool, places] of Object.entries(tools)) {
  const [a, b] = Object.values(places)
  // Two empty values are equal, but mean this script no longer finds the versions.
  if (a !== '' && a === b) {
    console.log(`✅ ${tool}: ${a}`)
    continue
  }
  process.exitCode = 1
  console.error(`❌ ${tool}: the versions differ or were not found`)
  for (const [place, value] of Object.entries(places)) {
    console.error(`   ${place}: ${value || 'nothing'}`)
  }
}
