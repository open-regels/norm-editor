import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { gzipSync } from 'node:zlib'
import N3 from 'n3'
import { startFakeTriplyDb, TOKEN } from '../helpers/fakeTriplyDb.js'

const mockState = vi.hoisted(() => ({ calls: [], result: { body: {} } }))

vi.mock('superagent', () => {
  const makeRequest = (url) => {
    const call = { url, headers: {}, sent: null }
    mockState.calls.push(call)
    const chain = {
      set: (k, v) => ((call.headers[k] = v), chain),
      buffer: () => chain,
      send: (body) => ((call.sent = body), chain),
      accept: () => Promise.resolve(mockState.result),
    }
    return chain
  }
  return { default: { post: makeRequest } }
})

vi.mock('@triply/triplydb', () => ({ default: { get: vi.fn() } }))

const { default: TriplyApp } = await import('@triply/triplydb')
const { getDataset, loadGraph, sparqlSelect, resetTriplyForTests } = await import('../../src/triply.js')
const { storeToString } = await import('../../src/rdf.js')

const env = { ...process.env }

beforeEach(() => {
  resetTriplyForTests()
  TriplyApp.get.mockReset()
  mockState.calls = []
  process.env.TRIPLY_ENDPOINT = 'https://triply.example/'
  process.env.TRIPLY_KEY_R = 'secret-token'
  process.env.TRIPLY_DATASET = 'datasets/TNO/editor/services/sparql'
  delete process.env.TRIPLY_ACCOUNT
  delete process.env.TRIPLY_DATASET_NAME
})

afterEach(() => {
  process.env = { ...env }
})

const mockClient = () => {
  const dataset = { name: 'ds' }
  const account = { getDataset: vi.fn().mockResolvedValue(dataset) }
  const client = { getAccount: vi.fn().mockResolvedValue(account) }
  TriplyApp.get.mockReturnValue(client)
  return { client, account, dataset }
}

describe('getDataset', () => {
  it('memoises: two calls hit App.get once', async () => {
    const { dataset } = mockClient()
    const a = await getDataset()
    const b = await getDataset()
    expect(a).toBe(dataset)
    expect(b).toBe(dataset)
    expect(TriplyApp.get).toHaveBeenCalledTimes(1)
    expect(TriplyApp.get).toHaveBeenCalledWith({ url: 'https://triply.example/', token: 'secret-token' })
  })

  it('defaults to account TNO and dataset editor', async () => {
    const { client, account } = mockClient()
    await getDataset()
    expect(client.getAccount).toHaveBeenCalledWith('TNO')
    expect(account.getDataset).toHaveBeenCalledWith('editor')
  })

  it('honours TRIPLY_ACCOUNT and TRIPLY_DATASET_NAME', async () => {
    process.env.TRIPLY_ACCOUNT = 'ACME'
    process.env.TRIPLY_DATASET_NAME = 'other'
    const { client, account } = mockClient()
    await getDataset()
    expect(client.getAccount).toHaveBeenCalledWith('ACME')
    expect(account.getDataset).toHaveBeenCalledWith('other')
  })

  it('does not cache a failure', async () => {
    const { client } = mockClient()
    client.getAccount.mockRejectedValueOnce(new Error('down'))
    await expect(getDataset()).rejects.toThrow('down')
    await expect(getDataset()).resolves.toEqual({ name: 'ds' })
  })
})

describe('sparqlSelect', () => {
  it('posts the query to endpoint + dataset path with bearer auth', async () => {
    mockState.result = { body: { results: { bindings: [] } } }
    const out = await sparqlSelect('SELECT * {}')
    expect(out).toEqual({ results: { bindings: [] } })
    const [call] = mockState.calls
    expect(call.url).toBe('https://triply.example/datasets/TNO/editor/services/sparql')
    expect(call.headers.Authorization).toBe('Bearer secret-token')
    expect(call.headers.Accept).toBe('application/sparql-results+json')
    expect(call.sent).toEqual({ query: 'SELECT * {}' })
  })
})

// The real client, against a TriplyDB API on localhost: what our code expects of
// @triply/triplydb, from the first request to the store it returns.
describe('with the real client', () => {
  const EX = 'http://example.org/'
  const triG = (name, body) => `<${EX}${name}> { ${body} }`
  const graphs = {
    [`${EX}task`]: triG('task', `<${EX}t> <${EX}involves> <${EX}source> .`),
    [`${EX}interpretation`]: triG('interpretation', `<${EX}i> <${EX}label> "één 😀"@nl .`),
    [`${EX}source`]: triG('source', `<${EX}s> <${EX}part> [ <${EX}n> 1 ] .`),
  }
  const DATASET = '/datasets/TNO/editor'
  let api

  beforeEach(async () => {
    const { default: RealApp } = await vi.importActual('@triply/triplydb')
    TriplyApp.get.mockImplementation((config) => RealApp.get(config))
    api = await startFakeTriplyDb({ graphs })
    // The trailing slash is how the deployments set it.
    process.env.TRIPLY_ENDPOINT = `${api.url}/`
    process.env.TRIPLY_KEY_R = TOKEN
  })

  afterEach(() => api.close())

  it('finds the dataset and sends the token with every request', async () => {
    const dataset = await getDataset()
    await loadGraph(dataset, `${EX}task`)
    expect(api.requests.map((r) => r.key)).toEqual([
      'GET /info',
      'GET /accounts/TNO',
      `GET ${DATASET}`,
      `GET ${DATASET}/graphs`,
      `GET ${DATASET}/download.trig.gz`,
    ])
    expect(api.requests.every((r) => r.authorization === `Bearer ${TOKEN}`)).toBe(true)
  })

  it('lists the graphs of every page', async () => {
    const dataset = await getDataset()
    const names = (await dataset.getGraphs().toArray()).map((graph) => graph.graphName)
    expect(names).toEqual(Object.keys(graphs))
  })

  it('loads a graph of a later page into a store our own n3 can write', async () => {
    const store = await loadGraph(await getDataset(), `${EX}source`)
    expect(store.getObjects(`${EX}s`, `${EX}part`, null)).toHaveLength(1)
    const out = await storeToString(store.getQuads(), 'application/trig')
    const quads = new N3.Parser({ format: 'application/trig' }).parse(out)
    expect(quads).toHaveLength(2)
    expect(quads.every((quad) => quad.graph.value === `${EX}source`)).toBe(true)
    expect(quads.find((quad) => quad.object.termType === 'Literal').object.datatype.value)
      .toBe('http://www.w3.org/2001/XMLSchema#integer')
  })

  it('keeps the blank nodes of two graphs apart', async () => {
    const dataset = await getDataset()
    const [a] = (await loadGraph(dataset, `${EX}source`)).getObjects(`${EX}s`, null, null)
    const [b] = (await loadGraph(dataset, `${EX}source`)).getObjects(`${EX}s`, null, null)
    expect(a.termType).toBe('BlankNode')
    expect(a.value).not.toBe(b.value)
  })

  it('keeps language tags and characters outside ASCII', async () => {
    const store = await loadGraph(await getDataset(), `${EX}interpretation`)
    const [label] = store.getObjects(`${EX}i`, `${EX}label`, null)
    expect(label.value).toBe('één 😀')
    expect(label.language).toBe('nl')
  })

  it('loads every statement of a graph that arrives in many pieces', async () => {
    const statements = Array.from({ length: 20000 }, (_, i) => `<${EX}s${i}> <${EX}n> ${i} .`)
    graphs[`${EX}task`] = triG('task', statements.join('\n'))
    const store = await loadGraph(await getDataset(), `${EX}task`)
    expect(store.size).toBe(20000)
  })

  it('names a graph that does not exist', async () => {
    const dataset = await getDataset()
    await expect(loadGraph(dataset, `${EX}none`)).rejects.toThrow(`${EX}none`)
  })

  it('uploads a store of our own n3 and waits until the import is finished', async () => {
    const store = new N3.Store(new N3.Parser({ format: 'application/trig' }).parse(graphs[`${EX}interpretation`]))
    await (await getDataset()).importFromStore(store)
    expect(api.uploads).toHaveLength(1)
    const quads = new N3.Parser({ format: 'application/n-quads' }).parse(api.uploads[0])
    expect(quads).toHaveLength(1)
    expect(quads[0].equals(store.getQuads()[0])).toBe(true)
    expect(api.count(`POST ${DATASET}/jobs/job-1/start`)).toBe(1)
  })

  // Version 9 kept retrying this for almost two minutes.
  it('gives up at once when the TriplyDB instance is out of disk space', async () => {
    const add = `POST ${DATASET}/jobs/job-1/add`
    api.overrides[add] = (req, res) => {
      res.writeHead(507)
      res.end()
    }
    const dataset = await getDataset()
    await expect(dataset.importFromStore(new N3.Store(new N3.Parser().parse(`<${EX}s> <${EX}p> 1 .`))))
      .rejects.toThrow('507')
    expect(api.count(add)).toBe(1)
  })

  // The error middleware answers with the statusCode of the error, and logs and returns its message.
  it('passes on a 401 with its status and without the token', async () => {
    process.env.TRIPLY_KEY_R = 'wrong-token'
    const error = await getDataset().catch((e) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error.statusCode).toBe(401)
    expect(error.message).toContain('Invalid token.')
    expect(error.message).not.toContain('wrong-token')
  })

  it('passes on a 404 with its status', async () => {
    process.env.TRIPLY_DATASET_NAME = 'missing'
    await expect(getDataset()).rejects.toMatchObject({ statusCode: 404, message: expect.stringContaining('missing') })
  })

  it('fails when the connection drops, and works again on the next call', async () => {
    api.overrides['GET /accounts/TNO'] = (req) => req.socket.destroy()
    const error = await getDataset().catch((e) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error.statusCode).toBeUndefined()
    expect(api.count('GET /accounts/TNO')).toBe(1)
    api.overrides = {}
    await expect(getDataset()).resolves.toMatchObject({ slug: 'editor' })
  })

  it('fails when the connection drops halfway through a graph', async () => {
    api.overrides[`GET ${DATASET}/download.trig.gz`] = (req, res) => {
      const body = gzipSync(graphs[`${EX}task`])
      // No Content-Length here: with one, the client never settles (9.3.2 and 13.0.0 alike).
      res.writeHead(200, { 'Content-Type': 'application/gzip' })
      res.write(body.subarray(0, body.length / 2), () => req.socket.destroy())
    }
    const dataset = await getDataset()
    await expect(loadGraph(dataset, `${EX}task`)).rejects.toThrow()
  })
})
