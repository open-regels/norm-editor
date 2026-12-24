#!/usr/bin/env node
/*
 * all-green.mjs — exit 0 only when every job a workflow job needs succeeded.
 *
 * The required checks `test` and `build` in ci.yml each stand for a set of jobs.
 * They run with `if: always()`, because GitHub counts a skipped required check as
 * passed; this script then turns a failed, cancelled or skipped job into a red
 * check.
 *
 * Usage, in a job with `needs`:
 *   env:
 *     NEEDS: ${{ toJSON(needs) }}
 *   run: node scripts/all-green.mjs
 */

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// needs: the `needs` context, { <job id>: { result: 'success' | 'failure' | 'cancelled' | 'skipped' } }
export function allGreen(needs) {
  const jobs = Object.entries(needs)
  const notGreen = jobs
    .filter(([, job]) => job.result !== 'success')
    .map(([name, job]) => `${name}: ${job.result}`)
  return { ok: jobs.length > 0 && notGreen.length === 0, notGreen }
}

function main() {
  // A missing or malformed NEEDS throws here, which fails the check.
  const needs = JSON.parse(process.env.NEEDS)
  const { ok, notGreen } = allGreen(needs)
  if (ok) {
    console.log(`✅ All succeeded: ${Object.keys(needs).join(', ')}`)
    return
  }
  console.error(`❌ Not all succeeded: ${notGreen.join(', ') || 'no jobs in NEEDS'}`)
  process.exitCode = 1
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main()
}
