// Run with: node --test scripts/check-prediction.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, 'check-prediction.mjs')
const baseline = JSON.parse(
  readFileSync(join(HERE, '..', 'nlp_api', 'API_NLP', 'prediction-baseline.json'), 'utf8'),
)

// Asynchronous: the server below runs in this process and has to keep answering.
function run(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env: { ...process.env, PREDICTION_TIMEOUT_MS: '5000', PREDICTION_PAUSE_MS: '10', ...env },
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('close', (status) => resolve({ status, output }))
  })
}

// Runs the script against a server on a free port. `answer(n, res)` handles
// request number n; every request seen is returned.
async function check(answer, env) {
  const requests = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, body })
      answer(requests.length, res)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const result = await run([`http://127.0.0.1:${server.address().port}`], env)
    return { ...result, requests }
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

function json(res, body, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

test('the recorded answer passes', async () => {
  const { status, output, requests } = await check((n, res) => json(res, baseline.response))
  assert.equal(status, 0, output)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].method, 'POST')
  assert.equal(requests[0].url, '/api/predict')
  assert.deepEqual(JSON.parse(requests[0].body), baseline.request)
})

test('a different answer fails at once and shows both', async () => {
  const other = structuredClone(baseline.response)
  other.predicted_entities[3][1] = 'SomethingElse'
  const { status, output, requests } = await check((n, res) => json(res, other))
  assert.equal(status, 1)
  assert.equal(requests.length, 1)
  assert.ok(output.includes(JSON.stringify(baseline.response)), output)
  assert.ok(output.includes(JSON.stringify(other)), output)
})

test('the whole answer counts, not only the entities', async () => {
  const other = { ...baseline.response, model: 'another-model' }
  const { status, output } = await check((n, res) => json(res, other))
  assert.equal(status, 1)
  assert.match(output, /differs/)
})

test('a server that fails first and then answers passes', async () => {
  const { status, output, requests } = await check((n, res) =>
    n < 3 ? json(res, { error: 'starting' }, 503) : json(res, baseline.response),
  )
  assert.equal(status, 0, output)
  assert.equal(requests.length, 3)
})

test('a server that keeps failing fails after three tries', async () => {
  const { status, output, requests } = await check((n, res) => json(res, { error: 'broken' }, 500))
  assert.equal(status, 1)
  assert.equal(requests.length, 3)
  assert.match(output, /HTTP 500.*broken/)
})

test('a server that never answers fails', async () => {
  const { status, requests } = await check(() => {}, { PREDICTION_TIMEOUT_MS: '200' })
  assert.equal(status, 1)
  assert.equal(requests.length, 3)
})

test('no site url fails', async () => {
  const { status, output } = await run([])
  assert.equal(status, 1)
  assert.match(output, /Usage/)
})
