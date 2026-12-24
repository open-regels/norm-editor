#!/usr/bin/env node
/*
 * check-prediction.mjs — compare one prediction of a running site with the
 * recorded answer, so an update that changes what the NLP model returns is seen.
 *
 * Posts `request` of nlp_api/API_NLP/prediction-baseline.json to
 * <site-url>/api/predict and exits 1 unless the answer equals `response`. The
 * baseline is what acceptance answered on 24 December 2026, including its known
 * flaw: the special token [CLS] is returned as an entity. When a change to the
 * answer is intended, record the new one in that file.
 *
 * Usage:
 *   node scripts/check-prediction.mjs https://acc.norm-editor.open-regels.nl
 *
 * Environment:
 *   PREDICTION_TIMEOUT_MS   how long to wait per try (default: 60000); the first
 *                           request after a deploy loads the model
 *   PREDICTION_PAUSE_MS     pause between tries (default: 5000)
 */

import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'

const TRIES = 3
const TIMEOUT_MS = Number(process.env.PREDICTION_TIMEOUT_MS || 60_000)
const PAUSE_MS = Number(process.env.PREDICTION_PAUSE_MS || 5_000)
const BASELINE = new URL('../nlp_api/API_NLP/prediction-baseline.json', import.meta.url)

// The answer of the first try that gets one. No answer, an HTTP error or a body
// that is not JSON counts as a failed try; the last one is thrown.
async function predict(url, request) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const body = await response.text()
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.slice(0, 500)}`)
      return JSON.parse(body)
    } catch (error) {
      const reason = error.cause ? `${error.message} (${error.cause.message})` : error.message
      console.error(`Try ${attempt}/${TRIES}: ${reason}`)
      if (attempt === TRIES) throw new Error(`no usable answer from ${url}`, { cause: error })
    }
    await sleep(PAUSE_MS)
  }
}

async function main() {
  const site = process.argv[2]
  if (!site) throw new Error('Usage: check-prediction.mjs <site-url>')

  const { request, response: expected } = JSON.parse(readFileSync(BASELINE, 'utf8'))
  const url = new URL('/api/predict', site)
  const actual = await predict(url, request)
  if (!isDeepStrictEqual(actual, expected)) {
    console.error(`expected: ${JSON.stringify(expected)}`)
    console.error(`actual:   ${JSON.stringify(actual)}`)
    throw new Error(`the prediction of ${url} differs from prediction-baseline.json`)
  }
  console.log(`✅ ${url} gives the recorded prediction`)
}

// exitCode instead of process.exit(), so pending output is still written.
main().catch((error) => {
  console.error(`❌ ${error.message}`)
  process.exitCode = 1
})
