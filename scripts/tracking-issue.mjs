#!/usr/bin/env node
/*
 * tracking-issue.mjs — the issues of the daily audit and the quarterly review.
 *
 * Usage: node scripts/tracking-issue.mjs audit
 *   One open issue at a time. Not clean: open it, or replace its text; a comment
 *   says so when the findings changed, because GitHub tells nobody about a changed
 *   text. Clean: say so in a comment and close it.
 *
 * Usage: node scripts/tracking-issue.mjs review
 *   One issue per quarter. When it is there, open or closed, the new evidence becomes
 *   a comment: people record their decisions in the text.
 *
 * Usage: node scripts/tracking-issue.mjs fit <file>
 *   Prints the file, cut to what fits in an issue. For the job that writes the
 *   report, because a job output has a limit too.
 *
 * Environment, for audit and review:
 *   REPORT             the Markdown report; empty when there is none
 *   STATUS             audit only: 0 is clean. Anything else, also nothing, is not
 *   AUDIT_ATTEMPT      audit only: the attempt of the run that the report is from
 *   GITHUB_RUN_ATTEMPT the attempt that runs now, set by GitHub
 *   QUARTER            review only, as 2026-Q4; the current one when empty
 *   RUN_URL            the workflow run
 *   GITHUB_REPOSITORY, GITHUB_TOKEN, and GITHUB_API_URL when not the public one
 *
 * The report has texts from advisory databases and package registries. They are sent
 * as JSON and never pass through a shell, and an "@" outside code is made harmless, so
 * that no text can notify people. Only an issue that github-actions[bot] opened is
 * touched: anyone can open one with the same title.
 *
 * Exits 0 when the issue is up to date, 2 when not.
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const AUDIT_TITLE = 'Daily dependency audit: failing advisory'
const BOT = 'github-actions[bot]'
// GitHub refuses a text of more than 65536 characters. This leaves room for what is
// put around the report. In bytes, because an environment variable has a limit too.
const LIMIT = 60000

export function fit(report) {
  const bytes = Buffer.from(report)
  if (bytes.length <= LIMIT) return report
  const room = bytes.subarray(0, LIMIT).toString()
  const cut = room.slice(0, room.lastIndexOf('\n'))
  const open = cut.split('<details>').length > cut.split('</details>').length
  return `${cut}\n${open ? '\n</details>\n' : ''}\n**The rest did not fit here.** The whole report is in the summary of the run.\n`
}

// A zero-width space after the "@" stops the mention. Code is left alone, because
// GitHub mentions nobody there and people copy package names from it.
export function withoutMentions(markdown) {
  return markdown
    .split('\n')
    .map((line) =>
      line
        .split(/((?<!`)(`+)(?!`).*?(?<!`)\2(?!`))/)
        // The capture groups come along: text, code, backticks, text, ...
        .map((part, i) => (i % 3 === 0 ? part.replace(/@(?=\w)/g, '@\u200b') : i % 3 === 1 ? part : ''))
        .join('')
    )
    .join('\n')
}

// Every finding, verdict and "could not run" is a list item; the headings have commits.
export function fingerprint(report) {
  const items = report.split('\n').filter((line) => line.startsWith('- '))
  return createHash('sha256').update(items.sort().join('\n')).digest('hex').slice(0, 16)
}

function client(env, fetchImpl) {
  const { GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token, RUN_URL: run } = env
  if (!repository || !token || !run) throw new Error('GITHUB_REPOSITORY, GITHUB_TOKEN and RUN_URL are needed')
  const base = `${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${repository}/issues`
  return async (method, path, body) => {
    const res = await fetchImpl(base + path, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'tracking-issue',
        'x-github-api-version': '2022-11-28',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    })
    if (!res.ok) throw new Error(`GitHub answered ${res.status} to ${method} issues${path}`)
    return res.json()
  }
}

async function find(api, title, state) {
  // The list and not the search: a new issue can be missing from the search for a while.
  for (let page = 1; ; page += 1) {
    const issues = await api('GET', `?creator=${encodeURIComponent(BOT)}&state=${state}&per_page=100&page=${page}`)
    const found = issues.find((issue) => issue.title === title && issue.user.login === BOT && !issue.pull_request)
    if (found || issues.length < 100) return found
  }
}

export async function audit(env, fetchImpl = fetch) {
  // Running only this job again gets the result of back then, which can close an issue
  // that is right today, or bring back findings that are gone.
  if (env.AUDIT_ATTEMPT && env.AUDIT_ATTEMPT !== env.GITHUB_RUN_ATTEMPT) {
    throw new Error('This result is from an earlier attempt. Run the whole workflow again.')
  }
  const api = client(env, fetchImpl)
  const report = env.REPORT || '- **The audit gave no report.** See the run.'
  const existing = await find(api, AUDIT_TITLE, 'open')

  if (env.STATUS === '0' && env.REPORT) {
    if (!existing) return 'Clean, and there is no open issue.'
    await api('POST', `/${existing.number}/comments`, { body: `Nothing fails any more, so this closes. ${env.RUN_URL}` })
    await api('PATCH', `/${existing.number}`, { state: 'closed', state_reason: 'completed' })
    return `Clean: closed #${existing.number}.`
  }

  const mark = `<!-- findings: ${fingerprint(report)} -->`
  const body = [
    mark,
    'The daily audit does not pass. "When the audit issue appears" in `SECURITY-PIPELINE.md` has the steps.',
    'This text is replaced every day, and the issue closes when nothing fails any more.',
    '',
    `Last run: ${env.RUN_URL}`,
    '',
    withoutMentions(fit(report)),
  ].join('\n')
  if (!existing) {
    const { number } = await api('POST', '', { title: AUDIT_TITLE, body, labels: ['security', 'ci'] })
    return `Opened #${number}.`
  }
  // The comment first: when it fails the old text stays, and the next run tries again.
  const same = existing.body?.startsWith(mark)
  if (!same) {
    const text = `The findings changed; the text above has them. ${env.RUN_URL}`
    await api('POST', `/${existing.number}/comments`, { body: text })
  }
  await api('PATCH', `/${existing.number}`, { body })
  return `Updated #${existing.number}; the findings ${same ? 'are the same' : 'changed'}.`
}

export async function review(env, fetchImpl = fetch, now = new Date()) {
  const api = client(env, fetchImpl)
  // Empty when the job stopped before it could say.
  const quarter = env.QUARTER || `${now.getUTCFullYear()}-Q${Math.floor(now.getUTCMonth() / 3) + 1}`
  if (!/^\d{4}-Q[1-4]$/.test(quarter)) throw new Error('QUARTER must look like 2026-Q4')
  const title = `Quarterly dependency review: ${quarter}`
  const report = env.REPORT || '**The review gave no report.** See the run, and run the workflow again.'
  const body = `Run: ${env.RUN_URL}\n\n${withoutMentions(fit(report))}`
  const existing = await find(api, title, 'all')
  if (existing) {
    await api('POST', `/${existing.number}/comments`, { body })
    return `Added the evidence to #${existing.number}.`
  }
  const { number } = await api('POST', '', { title, body, labels: ['dependencies'] })
  return `Opened #${number}.`
}

async function main([command, file]) {
  if (command === 'fit' && file) process.stdout.write(fit(readFileSync(file, 'utf8')))
  else if (command === 'audit') console.log(await audit(process.env))
  else if (command === 'review') console.log(await review(process.env))
  else throw new Error('Usage: node scripts/tracking-issue.mjs audit | review | fit <file>')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(`❌ ${err.message}`)
    process.exitCode = 2
  })
}
