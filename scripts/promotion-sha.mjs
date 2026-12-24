#!/usr/bin/env node
/*
 * promotion-sha.mjs — the acceptance commit a merge to main promotes, or a
 * refusal with the reason.
 *
 * A merge commit on main has no images of its own: ci.yml built and rolled out
 * the acc commit that was merged, its second parent. Prints `sha=<that commit>`,
 * ready for $GITHUB_OUTPUT, only when all of these hold:
 *   1. HEAD is a merge commit of two parents;
 *   2. its second parent is on acc (acc may have moved on since);
 *   3. both hold the same files, so main has nothing acceptance did not run;
 *   4. HEAD is main's current head on GitHub: a re-run of an older run would
 *      quietly take production back. origin/main cannot tell, because
 *      actions/checkout sets it to the commit of the run;
 *   5. a ci.yml push run on acc for that commit succeeded, its deploy included.
 * Anything else, "could not tell" included, exits 1 and prints no sha.
 *
 * Usage, in a checkout of main with the full history and origin/acc:
 *   node scripts/promotion-sha.mjs
 *
 * Environment, for gh: GH_TOKEN (`contents: read` and `actions: read`) and
 * GH_REPO (<owner>/<name>).
 */

import { execFileSync, spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const GH_TIMEOUT_MS = 60_000

// What a failed command said, or why it did not run at all.
function reason(error) {
  return String(error.stderr ?? '').trim() || error.message
}

function git(cwd, ...args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  } catch (error) {
    throw new Error(`git ${args[0]} failed: ${reason(error)}`, { cause: error })
  }
}

// merge-base answers with its exit code: 0 yes, 1 no, anything else an error.
function isAncestor(cwd, commit, branch) {
  const result = spawnSync('git', ['merge-base', '--is-ancestor', commit, branch], {
    cwd,
    encoding: 'utf8',
  })
  if (result.status === 0) return true
  if (result.status === 1) return false
  throw new Error(`git merge-base failed: ${reason(result.error ?? result)}`)
}

export function promotionSha({ cwd = process.cwd(), head = 'HEAD', acc = 'origin/acc' } = {}) {
  // In a shallow clone a merge commit can look like one without parents.
  if (git(cwd, 'rev-parse', '--is-shallow-repository') !== 'false') {
    throw new Error('this clone is shallow; the check needs the full history (fetch-depth: 0)')
  }

  const [commit, ...parents] = git(cwd, 'rev-list', '--parents', '-n', '1', head, '--').split(' ')
  if (parents.length < 2) {
    throw new Error(
      `${commit} is not a merge commit. Production takes merges of acc only, made with ` +
        '"Create a merge commit"; a squash, a rebase or a direct commit has no images.',
    )
  }
  if (parents.length > 2) {
    throw new Error(`${commit} merges ${parents.length - 1} branches at once; a promotion merges acc only`)
  }

  const promoted = parents[1]
  let accHead
  try {
    accHead = git(cwd, 'rev-parse', '--verify', `${acc}^{commit}`)
  } catch (error) {
    throw new Error(`cannot find ${acc}; the checkout has to fetch it (${error.message})`, { cause: error })
  }
  if (!isAncestor(cwd, promoted, accHead)) {
    throw new Error(`${promoted}, which ${commit} merged, is not on acc; only acc is promoted`)
  }
  if (git(cwd, 'rev-parse', `${commit}^{tree}`) !== git(cwd, 'rev-parse', `${promoted}^{tree}`)) {
    throw new Error(
      `the content of ${commit} differs from ${promoted}: main holds changes acceptance did not run. ` +
        'Bring them to acc first, then promote again.',
    )
  }
  return promoted
}

// runs: newest first, as `gh run list` gives them. One success is enough: the
// images are pushed and acceptance has run them.
export function acceptanceState(runs) {
  if (runs.some((run) => run.status === 'completed' && run.conclusion === 'success')) return 'green'
  if (runs.length === 0) return 'missing'
  return runs[0].status === 'completed' ? 'failed' : 'running'
}

function gh(...args) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: 'pipe', timeout: GH_TIMEOUT_MS })
  } catch (error) {
    throw new Error(`gh ${args[0]} ${args[1]} failed: ${reason(error)}`, { cause: error })
  }
}

function currentMainHead() {
  const repo = process.env.GH_REPO ?? ''
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`GH_REPO is not <owner>/<name>: '${repo}'`)
  const answer = gh('api', `repos/${repo}/git/ref/heads/main`, '--jq', '.object.sha').trim()
  if (!/^[0-9a-f]{40}$/.test(answer)) {
    throw new Error(`gh api gave an unreadable head of main: ${answer.slice(0, 500) || '(empty)'}`)
  }
  return answer
}

function acceptanceRuns(sha) {
  const args = ['run', 'list', '--workflow', 'ci.yml', '--branch', 'acc', '--event', 'push']
  args.push('--commit', sha, '--json', 'status,conclusion')
  const output = gh(...args)

  let runs
  try {
    runs = JSON.parse(output)
  } catch {
    // reported below, together with JSON of another shape
  }
  const readable =
    Array.isArray(runs) &&
    runs.every((run) => typeof run?.status === 'string' && typeof run?.conclusion === 'string')
  if (!readable) throw new Error(`gh run list gave an unreadable answer: ${output.slice(0, 500) || '(empty)'}`)
  return runs
}

const REFUSALS = {
  running: (sha) =>
    `acceptance is still running ${sha}. Re-run this job once that ci.yml run on acc is done and green.`,
  failed: (sha) =>
    `the ci.yml run of ${sha} on acc did not succeed. Re-run the ci.yml run of that commit; ` +
    'once it is green, re-run this job.',
  missing: (sha) =>
    `there is no ci.yml run of ${sha} on acc. Re-run the ci.yml run of that commit if GitHub still ` +
    'lists it, then re-run this job; otherwise promote a newer acc commit.',
}

function main() {
  const sha = promotionSha()
  const head = git(process.cwd(), 'rev-parse', 'HEAD')
  const mainHead = currentMainHead()
  if (mainHead !== head) {
    throw new Error(
      `main has moved on since this run: it is at ${mainHead}, this run is for ${head}. ` +
        'Use the newest run, or roll back by hand.',
    )
  }
  const state = acceptanceState(acceptanceRuns(sha))
  if (state !== 'green') throw new Error(REFUSALS[state](sha))
  console.error(`✅ ${sha} succeeded on acceptance`)
  console.log(`sha=${sha}`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main()
  } catch (error) {
    console.error(`❌ ${error.message}`)
    process.exitCode = 1
  }
}
