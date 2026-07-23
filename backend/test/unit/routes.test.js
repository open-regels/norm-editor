import { describe, it, expect, beforeEach, vi } from 'vitest'
import { inject } from 'light-my-request'

// Controllable state for the superagent mock, shared with the hoisted factory below.
const mockState = vi.hoisted(() => ({ result: { body: {} }, error: null }))

// Mock the SPARQL HTTP client. In app.js the chain is:
//   SuperAgent.post(url).set(...).set(...).buffer(...).send(...).accept('json')
// where `.accept` is terminal and its result is awaited.
vi.mock('superagent', () => {
  const makeRequest = () => {
    const chain = {}
    for (const method of ['set', 'buffer', 'send']) chain[method] = () => chain
    chain.accept = () =>
      mockState.error ? Promise.reject(mockState.error) : Promise.resolve(mockState.result)
    return chain
  }
  return { default: { post: () => makeRequest() } }
})

// The TriplyDB client is only reached by routes we don't exercise here; stub it
// so importing the app never touches the real SDK.
vi.mock('@triply/triplydb', () => ({ default: { get: vi.fn() } }))

const { app } = await import('../../src/app.js')

// light-my-request injects a fake request straight into the Express app (which is
// itself a (req, res) handler), so no TCP server is started.
const inject_app = (opts) => inject(app, opts)

// NOTE: these POST routes don't read req.body, and the app double-parses bodies
// (global bodyParser.json + a route-level one). A real server tolerates the
// double read, but light-my-request's request stream can only be consumed once,
// so we send no payload rather than trip "stream is not readable".

beforeEach(() => {
  mockState.result = { body: {} }
  mockState.error = null
})

describe('GET /', () => {
  it('returns the API welcome message', async () => {
    const res = await inject_app({ method: 'GET', url: '/' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ message: 'Welcome to the Interpretation Editor API!' })
  })
})

describe('GET /api/getSources', () => {
  it('returns 200 with the SPARQL results when the query succeeds', async () => {
    const sparqlBody = { results: { bindings: [{ title: { value: 'A source' } }] } }
    mockState.result = { body: sparqlBody }

    const res = await inject_app({ method: 'GET', url: '/api/getSources' })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.message).toBe('Sources retrieved!')
    expect(body.sources).toEqual(sparqlBody)
  })

  it('returns 500 when the SPARQL request throws', async () => {
    mockState.error = new Error('upstream down')

    const res = await inject_app({ method: 'GET', url: '/api/getSources' })

    expect(res.statusCode).toBe(500)
    expect(res.json().message).toContain('Error retrieving sources!')
  })

  it('returns 500 when the reply has no body', async () => {
    mockState.result = { body: null }

    const res = await inject_app({ method: 'GET', url: '/api/getSources' })

    expect(res.statusCode).toBe(500)
    expect(res.json().message).toBe('Error retrieving sources!')
  })
})

describe('POST /api/getTasksFromTriply', () => {
  it('returns 200 with the tasks when the query succeeds', async () => {
    const sparqlBody = { results: { bindings: [{ title: { value: 'A task' } }] } }
    mockState.result = { body: sparqlBody }

    const res = await inject_app({ method: 'POST', url: '/api/getTasksFromTriply' })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.message).toBe('Tasks retrieved!')
    expect(body.tasks).toEqual(sparqlBody)
  })

  it('returns 500 when the SPARQL request throws', async () => {
    mockState.error = new Error('upstream down')

    const res = await inject_app({ method: 'POST', url: '/api/getTasksFromTriply' })

    expect(res.statusCode).toBe(500)
    expect(res.json().message).toContain('Error retrieving tasks!')
  })
})
