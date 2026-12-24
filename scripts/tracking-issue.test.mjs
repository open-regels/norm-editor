// Run with: node --test scripts/tracking-issue.test.mjs
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit, AUDIT_TITLE, fit, review, withoutMentions } from './tracking-issue.mjs'

const BOT = { login: 'github-actions[bot]' }
const ENV = { GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', RUN_URL: 'https://example.invalid/run/1' }
const FINDINGS = '- acc, gui: **has advisories that fail**\n\n### acc (abc): gui\n\n- **high** in `@scope/a`: `A title`\n'

// Stands in for GitHub: answers the list with `issues` and records every write.
function github(issues, { failOn } = {}) {
  const writes = []
  const fetchImpl = async (url, { method, body }) => {
    const path = url.replace('https://api.github.com/repos/o/r/issues', '')
    if (method === failOn) return { ok: false, status: 403 }
    if (method === 'GET') {
      const query = new URLSearchParams(path)
      const page = Number(query.get('page'))
      const state = query.get('state')
      const listed = issues.filter((issue) => state === 'all' || issue.state === state)
      return { ok: true, json: async () => listed.slice((page - 1) * 100, page * 100) }
    }
    writes.push([method, path, JSON.parse(body)])
    return { ok: true, json: async () => ({ number: 99 }) }
  }
  return { writes, fetchImpl }
}

const issue = (extra) => ({ number: 7, title: AUDIT_TITLE, user: BOT, state: 'open', body: '', ...extra })

describe('the daily audit', () => {
  test('opens an issue on a finding, with both labels', async () => {
    const { writes, fetchImpl } = github([])
    await audit({ ...ENV, STATUS: '1', REPORT: FINDINGS }, fetchImpl)
    assert.equal(writes.length, 1)
    const [method, path, body] = writes[0]
    assert.deepEqual([method, path, body.title, body.labels], ['POST', '', AUDIT_TITLE, ['security', 'ci']])
    assert.ok(body.body.includes('- **high** in `@scope/a`: `A title`'))
  })

  test('replaces the text the next day, and comments only when the findings changed', async () => {
    const first = github([])
    await audit({ ...ENV, STATUS: '1', REPORT: FINDINGS }, first.fetchImpl)
    const { body } = first.writes[0][2]

    const same = github([issue({ body })])
    await audit({ ...ENV, STATUS: '1', REPORT: FINDINGS.replace('(abc)', '(def)') }, same.fetchImpl)
    assert.deepEqual(same.writes.map(([method, path]) => [method, path]), [['PATCH', '/7']])

    const changed = github([issue({ body })])
    await audit({ ...ENV, STATUS: '1', REPORT: `${FINDINGS}- **high** in \`b\`: \`B\`\n` }, changed.fetchImpl)
    assert.deepEqual(changed.writes.map(([method, path]) => [method, path]), [['POST', '/7/comments'], ['PATCH', '/7']])
  })

  test('closes the issue when clean, and does nothing without one', async () => {
    const open = github([issue()])
    await audit({ ...ENV, STATUS: '0', REPORT: 'x' }, open.fetchImpl)
    assert.deepEqual(open.writes.map(([method, path, body]) => [method, path, body.state]), [
      ['POST', '/7/comments', undefined],
      ['PATCH', '/7', 'closed'],
    ])
    const none = github([])
    await audit({ ...ENV, STATUS: '0', REPORT: 'x' }, none.fetchImpl)
    assert.deepEqual(none.writes, [])
  })

  test('names a heading that exists', async () => {
    const { writes, fetchImpl } = github([])
    await audit({ ...ENV, STATUS: '1', REPORT: FINDINGS }, fetchImpl)
    const [, heading] = writes[0][2].body.match(/"([^"]+)" in `SECURITY-PIPELINE\.md`/)
    const register = readFileSync(new URL('../SECURITY-PIPELINE.md', import.meta.url), 'utf8')
    assert.ok(register.split(/\r?\n/).includes(`## ${heading}`), heading)
  })

  test('a comment that fails leaves the text, so that the next run tries again', async () => {
    const { writes, fetchImpl } = github([issue({ body: 'old' })], { failOn: 'POST' })
    await assert.rejects(audit({ ...ENV, STATUS: '1', REPORT: FINDINGS }, fetchImpl))
    assert.deepEqual(writes, [])
  })

  test('changes nothing with the result of an earlier attempt of the run', async () => {
    for (const STATUS of ['0', '1']) {
      const { writes, fetchImpl } = github([issue()])
      const env = { ...ENV, STATUS, REPORT: FINDINGS, AUDIT_ATTEMPT: '1', GITHUB_RUN_ATTEMPT: '2' }
      await assert.rejects(audit(env, fetchImpl), /earlier attempt/)
      assert.deepEqual(writes, [])
      await audit({ ...env, AUDIT_ATTEMPT: '2' }, fetchImpl)
      assert.ok(writes.length)
    }
    // An audit that stopped before its result has no attempt either.
    const { writes, fetchImpl } = github([])
    await audit({ ...ENV, STATUS: '', REPORT: '', AUDIT_ATTEMPT: '', GITHUB_RUN_ATTEMPT: '2' }, fetchImpl)
    assert.equal(writes.length, 1)
  })

  test('a missing status or report is never clean', async () => {
    for (const env of [{ STATUS: '', REPORT: '' }, { STATUS: '0', REPORT: '' }, { REPORT: 'x' }, { STATUS: '2', REPORT: 'x' }]) {
      const { writes, fetchImpl } = github([])
      await audit({ ...ENV, ...env }, fetchImpl)
      assert.equal(writes[0]?.[0], 'POST', JSON.stringify(env))
    }
  })

  test('leaves alone what somebody else opened, a pull request, and a closed issue', async () => {
    const { writes, fetchImpl } = github([
      issue({ number: 1, user: { login: 'someone' } }),
      issue({ number: 2, pull_request: {} }),
      issue({ number: 3, state: 'closed' }),
    ])
    await audit({ ...ENV, STATUS: '1', REPORT: FINDINGS }, fetchImpl)
    assert.deepEqual(writes.map(([method, path]) => [method, path]), [['POST', '']])
  })

  test('finds the issue on a later page', async () => {
    const others = Array.from({ length: 100 }, (_, i) => issue({ number: 100 + i, title: 'other' }))
    const { writes, fetchImpl } = github([...others, issue()])
    await audit({ ...ENV, STATUS: '1', REPORT: FINDINGS }, fetchImpl)
    assert.deepEqual(writes.map(([method, path]) => [method, path]), [['POST', '/7/comments'], ['PATCH', '/7']])
  })

  test('an answer of GitHub that is not a success is an error, without the token', async () => {
    for (const failOn of ['GET', 'POST']) {
      await assert.rejects(
        audit({ ...ENV, GITHUB_TOKEN: 'secret-value', STATUS: '1', REPORT: FINDINGS }, github([], { failOn }).fetchImpl),
        (err) => /answered 403/.test(err.message) && !err.message.includes('secret-value')
      )
    }
  })
})

describe('the quarterly review', () => {
  const env = { ...ENV, QUARTER: '2027-Q1', REPORT: '## backend' }
  const title = 'Quarterly dependency review: 2027-Q1'

  test('opens one issue per quarter', async () => {
    const { writes, fetchImpl } = github([issue({ title: 'Quarterly dependency review: 2026-Q4' })])
    await review(env, fetchImpl)
    assert.deepEqual([writes.length, writes[0][1], writes[0][2].title, writes[0][2].labels], [1, '', title, ['dependencies']])
  })

  test('adds a comment when the issue is there, also a closed one', async () => {
    const { writes, fetchImpl } = github([issue({ title, state: 'closed' })])
    await review(env, fetchImpl)
    assert.deepEqual(writes.map(([method, path]) => [method, path]), [['POST', '/7/comments']])
  })

  test('says so when there is no report, and falls back on the current quarter', async () => {
    const { writes, fetchImpl } = github([])
    await review({ ...env, REPORT: '' }, fetchImpl)
    assert.match(writes[0][2].body, /gave no report/)
    await review({ ...env, QUARTER: '' }, fetchImpl, new Date('2027-04-02T06:23:00Z'))
    assert.equal(writes[1][2].title, 'Quarterly dependency review: 2027-Q2')
    await assert.rejects(review({ ...env, QUARTER: 'x' }, fetchImpl), /QUARTER/)
  })
})

describe('the text', () => {
  test('mentions nobody outside code', () => {
    assert.equal(
      withoutMentions('hi @someone and `@scope/a` and ``x ` @b`` (@org/team)\n@last'),
      'hi @\u200bsomeone and `@scope/a` and ``x ` @b`` (@\u200borg/team)\n@\u200blast'
    )
    assert.equal(withoutMentions('a ` @someone'), 'a ` @\u200bsomeone')
  })

  test('is cut at a line, with open details closed and a note', () => {
    assert.equal(fit('short'), 'short')
    const cut = fit(`<details>\n${'- é line\n'.repeat(10000)}</details>\n`)
    assert.ok(Buffer.byteLength(cut) < 65536)
    assert.match(cut, /- é line\n\n<\/details>\n\n\*\*The rest did not fit here/)
  })
})
