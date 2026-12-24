import { describe, it, expect, beforeEach, vi } from 'vitest'
import { inject } from 'light-my-request'
import net from 'net'
import { Readable } from 'stream'
import N3 from 'n3'
import util from 'util'

// Controllable state for the superagent mock, shared with the hoisted factory below.
const mockState = vi.hoisted(() => ({ result: { body: {} }, error: null }))

// Mock the SPARQL HTTP client. In app.js the chain is:
//   SuperAgent.post(url).set(...).set(...).buffer(...).timeout(...).send(...).accept('json')
// where `.accept` is terminal and its result is awaited.
vi.mock('superagent', () => {
  const makeRequest = () => {
    const chain = {}
    for (const method of ['set', 'buffer', 'timeout', 'send']) chain[method] = () => chain
    chain.accept = () =>
      mockState.error ? Promise.reject(mockState.error) : Promise.resolve(mockState.result)
    return chain
  }
  return { default: { post: () => makeRequest() } }
})

// The TriplyDB client is only reached by routes we don't exercise here; stub it
// so importing the app never touches the real SDK.
vi.mock('@triply/triplydb', () => ({ default: { get: vi.fn() } }))

// Spy on the socket-level listen so we can tell whether importing the app opens a port.
const listenSpy = vi.spyOn(net.Server.prototype, 'listen').mockImplementation(function () {
  return this
})

const { app } = await import('../../src/app.js')
const { default: TriplyApp } = await import('@triply/triplydb')
const { resetTriplyForTests } = await import('../../src/triply.js')

// light-my-request injects a fake request straight into the Express app (which is
// itself a (req, res) handler), so no TCP server is started.
const inject_app = (opts) => inject(app, opts)

// Builds a fake Triply client: get() -> account -> dataset, with overridable dataset methods.
const mockTriplyClient = (datasetOverrides = {}) => {
  const dataset = {
    getGraph: vi.fn(),
    getGraphs: vi.fn(() => ({ toArray: async () => [] })),
    importFromStore: vi.fn().mockResolvedValue(undefined),
    ...datasetOverrides,
  }
  const account = { getDataset: vi.fn().mockResolvedValue(dataset) }
  const client = { getAccount: vi.fn().mockResolvedValue(account) }
  TriplyApp.get.mockReturnValue(client)
  return { client, account, dataset }
}

beforeEach(() => {
  resetTriplyForTests()
  TriplyApp.get.mockReset()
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

describe('GET /health', () => {
  it('reports ok without touching Triply', async () => {
    const res = await inject_app({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
    expect(TriplyApp.get).not.toHaveBeenCalled()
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

describe('CORS', () => {
  it('allows the default configured origin', async () => {
    const res = await inject_app({ method: 'GET', url: '/', headers: { origin: 'http://localhost:8080' } })
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:8080')
  })

  it('does not allow an unknown origin', async () => {
    const res = await inject_app({ method: 'GET', url: '/', headers: { origin: 'https://evil.example' } })
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('Triply-backed routes', () => {
  it('getTask returns 502 JSON when Triply rejects', async () => {
    const { client } = mockTriplyClient()
    client.getAccount.mockRejectedValue(new Error('down'))

    const res = await inject_app({ method: 'POST', url: '/api/getTask', payload: { iri: 'x' } })

    expect(res.statusCode).toBe(502)
    expect(res.json()).toEqual({ message: expect.stringContaining('down') })
  })

  it('saveTaskAtTriply returns 502 JSON when Triply rejects', async () => {
    const { client } = mockTriplyClient()
    client.getAccount.mockRejectedValue(new Error('down'))

    const res = await inject_app({
      method: 'POST',
      url: '/api/saveTaskAtTriply',
      payload: { task: '' },
    })

    expect(res.statusCode).toBe(502)
    expect(res.json()).toEqual({ message: expect.stringContaining('down') })
  })

  it('getTask body is an object, not a JSON string', async () => {
    const store = new N3.Store()
    mockTriplyClient({ getGraph: vi.fn().mockResolvedValue({ toStream: async () => Readable.from(store.getQuads()) }) })
    const { namedNode, quad } = N3.DataFactory
    store.addQuad(quad(namedNode('http://ex/s'), namedNode('http://ex/p'), namedNode('http://ex/o'), namedNode('http://ex/task')))

    const res = await inject_app({
      method: 'POST',
      url: '/api/getTask',
      payload: { iri: 'http://ex/task' },
    })

    expect(res.statusCode).toBe(200)
    expect(typeof res.json()).toBe('object')
    expect(res.json()).toHaveProperty('task')
  })

  it('getTask returns 504 JSON when Triply stops answering', async () => {
    mockTriplyClient({ getGraph: () => new Promise(() => {}) })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const answer = inject_app({ method: 'POST', url: '/api/getTask', payload: { iri: 'x' } })
      while (vi.getTimerCount() === 0) await new Promise(setImmediate)
      await vi.advanceTimersByTimeAsync(20000)
      const res = await answer
      expect(res.statusCode).toBe(504)
      expect(res.json()).toEqual({ message: expect.stringContaining('TriplyDB') })
    } finally {
      vi.useRealTimers()
      spy.mockRestore()
    }
  })

  it('importing app does not listen', () => {
    expect(listenSpy).not.toHaveBeenCalled()
  })
})

describe('saveTaskAtTriply error handling', () => {
  const validTrig = '<http://ex/g> { <http://ex/s> <http://ex/p> <http://ex/o> . }'

  it('returns 400 JSON for a malformed TriG body', async () => {
    mockTriplyClient()
    const res = await inject_app({
      method: 'POST',
      url: '/api/saveTaskAtTriply',
      payload: { task: 'this is { not valid trig' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toEqual({ message: expect.any(String) })
  })

  it('returns the statusCode of an importFromStore rejection', async () => {
    const err = Object.assign(new Error('forbidden'), { statusCode: 403 })
    mockTriplyClient({ importFromStore: vi.fn().mockRejectedValue(err) })
    const res = await inject_app({ method: 'POST', url: '/api/saveTaskAtTriply', payload: { task: validTrig } })
    expect(res.statusCode).toBe(403)
    expect(res.json()).toEqual({ message: expect.stringContaining('forbidden') })
  })

  it('returns 502 when importFromStore rejects without a statusCode', async () => {
    mockTriplyClient({ importFromStore: vi.fn().mockRejectedValue(new Error('boom')) })
    const res = await inject_app({ method: 'POST', url: '/api/saveTaskAtTriply', payload: { task: validTrig } })
    expect(res.statusCode).toBe(502)
    expect(res.json()).toEqual({ message: expect.stringContaining('boom') })
  })
})

describe('error middleware', () => {
  it('does not log the error object, so context.token never reaches the logs', async () => {
    const err = Object.assign(new Error('Illegal character in token'), {
      context: { token: 'secret-test-token' },
    })
    const { client } = mockTriplyClient()
    client.getAccount.mockRejectedValue(err)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await inject_app({ method: 'POST', url: '/api/saveTaskAtTriply', payload: { task: '' } })
      expect(res.statusCode).toBeGreaterThanOrEqual(400)
      expect(spy).toHaveBeenCalled()
      // Serialise every argument the way console would (inspect prints context)
      const logged = spy.mock.calls.flat().map((a) => util.inspect(a, { depth: null })).join('\n')
      expect(logged).not.toContain('secret-test-token')
      expect(logged).toContain('Illegal character in token')
    } finally {
      spy.mockRestore()
    }
  })
})
