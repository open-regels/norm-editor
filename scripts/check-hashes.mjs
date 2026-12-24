#!/usr/bin/env node
/*
 * check-hashes.mjs — fail when a requirements file has a line pip could install
 * without checking a hash.
 *
 * For nlp_api/API_NLP only: there `pip install --dry-run --require-hashes`, which
 * the audit job runs for the other files, downloads several GB.
 *
 * Usage: node scripts/check-hashes.mjs <requirements file>...
 */

import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PIN = /^[\w.-]+(\[[\w.,-]+\])?==[^\s;]+(\s*;.*?)?(\s+--hash=sha256:[0-9a-f]{64})+$/

export function checkHashes(text) {
  // As pip reads it: a comment ends its line, then a "\" joins the next one.
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n')
    .replace(/\\\n/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const problems = lines.filter((line) => !PIN.test(line))
  return { pins: lines.length - problems.length, problems }
}

function main(files) {
  if (files.length === 0) throw new Error('no requirements file given')
  for (const file of files) {
    const { pins, problems } = checkHashes(readFileSync(file, 'utf8'))
    for (const line of problems) console.error(`❌ ${file}: not an exact version with a sha256 hash: ${line}`)
    if (pins === 0) console.error(`❌ ${file}: no pinned package found`)
    if (pins === 0 || problems.length > 0) process.exitCode = 1
    else console.log(`✅ ${file}: ${pins} packages, each with a hash`)
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2))
}
