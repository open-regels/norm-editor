import { describe, it, expect, beforeEach, vi } from 'vitest'
import request from 'supertest'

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

beforeEach(() => {
  mockState.result = { body: {} }
  mockState.error = null
})

describe('GET /', () => {
  it('returns the API welcome message', async () => {
    const res = await request(app).get('/')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Welcome to the Interpretation Editor API!' })
  })
})

describe('GET /api/getSources', () => {
  it('returns 200 with the SPARQL results when the query succeeds', async () => {
    const sparqlBody = { results: { bindings: [{ title: { value: 'A source' } }] } }
    mockState.result = { body: sparqlBody }

    const res = await request(app).get('/api/getSources')

    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Sources retrieved!')
    expect(res.body.sources).toEqual(sparqlBody)
  })

  it('returns 500 when the SPARQL request throws', async () => {
    mockState.error = new Error('upstream down')

    const res = await request(app).get('/api/getSources')

    expect(res.status).toBe(500)
    expect(res.body.message).toContain('Error retrieving sources!')
  })

  it('returns 500 when the reply has no body', async () => {
    mockState.result = { body: null }

    const res = await request(app).get('/api/getSources')

    expect(res.status).toBe(500)
    expect(res.body.message).toBe('Error retrieving sources!')
  })
})

describe('POST /api/getTasksFromTriply', () => {
  it('returns 200 with the tasks when the query succeeds', async () => {
    const sparqlBody = { results: { bindings: [{ title: { value: 'A task' } }] } }
    mockState.result = { body: sparqlBody }

    const res = await request(app).post('/api/getTasksFromTriply').send({})

    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Tasks retrieved!')
    expect(res.body.tasks).toEqual(sparqlBody)
  })

  it('returns 500 when the SPARQL request throws', async () => {
    mockState.error = new Error('upstream down')

    const res = await request(app).post('/api/getTasksFromTriply').send({})

    expect(res.status).toBe(500)
    expect(res.body.message).toContain('Error retrieving tasks!')
  })
})
