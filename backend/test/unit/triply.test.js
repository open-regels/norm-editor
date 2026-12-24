import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setTimeout as sleep } from 'node:timers/promises'
import { constants, createGzip, gzipSync } from 'node:zlib'
import N3 from 'n3'
import { startFakeTriplyDb, TOKEN } from '../helpers/fakeTriplyDb.js'

const mockState = vi.hoisted(() => ({ calls: [], result: { body: {} }, real: false }))

vi.mock('superagent', async (importOriginal) => {
  const { default: real } = await importOriginal()
  const makeRequest = (url) => {
    const call = { url, headers: {}, sent: null }
    mockState.calls.push(call)
    const chain = {
      set: (k, v) => ((call.headers[k] = v), chain),
      buffer: () => chain,
      send: (body) => ((call.sent = body), chain),
      timeout: () => chain,
      accept: () => Promise.resolve(mockState.result),
    }
    return chain
  }
  return { default: { post: (url) => (mockState.real ? real.post(url) : makeRequest(url)) } }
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
  mockState.real = false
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

  it('fails at once when the connection drops halfway through a graph without a Content-Length', async () => {
    api.overrides[`GET ${DATASET}/download.trig.gz`] = (req, res) => {
      const body = gzipSync(graphs[`${EX}task`])
      res.writeHead(200, { 'Content-Type': 'application/gzip' })
      res.write(body.subarray(0, body.length / 2), () => req.socket.destroy())
    }
    const dataset = await getDataset()
    await expect(loadGraph(dataset, `${EX}task`)).rejects.toThrow()
  })

  it('fails on a graph that is not valid TriG', async () => {
    graphs[`${EX}task`] = 'not TriG'
    await expect(loadGraph(await getDataset(), `${EX}task`)).rejects.toThrow('line 1')
  })

  // The client does not report these (node-fetch loses them), so only the time limit does.
  // The clock of the limit is fake and the connection is real.
  describe('when TriplyDB stops answering', () => {
    const DOWNLOAD = `GET ${DATASET}/download.trig.gz`
    const STALLED = { status: 504, message: expect.stringContaining('TriplyDB') }

    // Handlers that send half of a body with a Content-Length, and then drop the connection or go silent.
    const half = (type, body, then) => (req, res) => {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length })
      res.write(body.subarray(0, body.length / 2), () => then(req))
    }
    const drop = (req) => req.socket.destroy()
    const silent = () => {}
    const json = Buffer.from('{ "accountName": "TNO" }')

    // The error of a promise, while the clock of the limit runs 1000 times too fast.
    const errorOf = async (promise) => {
      let settled = false
      const outcome = promise.then(() => null, (e) => e).finally(() => (settled = true))
      while (!settled) {
        await sleep(5)
        await vi.advanceTimersByTimeAsync(5000)
      }
      return outcome
    }

    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => vi.useRealTimers())

    it.each([['drops the connection', drop], ['goes silent', silent]])(
      'fails when it %s halfway through a graph',
      async (_, then) => {
        const dataset = await getDataset()
        api.overrides[DOWNLOAD] = half('application/gzip', gzipSync(graphs[`${EX}source`]), then)
        expect(await errorOf(loadGraph(dataset, `${EX}source`))).toMatchObject(STALLED)
        expect(vi.getTimerCount()).toBe(0)
        api.overrides = {}
        await expect(loadGraph(dataset, `${EX}source`)).resolves.toMatchObject({ size: 2 })
        expect(vi.getTimerCount()).toBe(0)
      },
    )

    it('fails when a download does not start', async () => {
      const dataset = await getDataset()
      api.overrides[DOWNLOAD] = silent
      expect(await errorOf(loadGraph(dataset, `${EX}source`))).toMatchObject(STALLED)
    })

    it('fails when the list of graphs does not come', async () => {
      const dataset = await getDataset()
      api.overrides[`GET ${DATASET}/graphs`] = half('application/json', json, drop)
      expect(await errorOf(loadGraph(dataset, `${EX}source`))).toMatchObject(STALLED)
    })

    // An unhandled rejection or error event would make the whole test run fail.
    it.each([DOWNLOAD, 'GET /info'])('is not harmed when %s fails after it gave up', async (key) => {
      let connection
      api.overrides[key] = (req, res) => {
        connection = req.socket
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.write('{')
      }
      const loading = getDataset().then((dataset) => loadGraph(dataset, `${EX}source`))
      while (!connection) await sleep(1)
      expect(await errorOf(loading)).toMatchObject(STALLED)
      connection.destroy()
      await sleep(50)
    })

    it('keeps loading a graph that comes slowly, however long it takes', async () => {
      const dataset = await getDataset()
      const added = vi.spyOn(N3.Store.prototype, 'addQuad')
      const gzip = createGzip()
      api.overrides[DOWNLOAD] = (req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/gzip' })
        gzip.pipe(res)
      }
      const loading = loadGraph(dataset, `${EX}task`)
      gzip.write(`<${EX}task> {`)
      for (let i = 1; i <= 10; i++) {
        gzip.write(`<${EX}s${i}> <${EX}p> ${i} .\n`)
        gzip.flush(constants.Z_SYNC_FLUSH)
        while (added.mock.calls.length < i) await sleep(1)
        await vi.advanceTimersByTimeAsync(15000)
      }
      gzip.end('}')
      expect((await loading).size).toBe(10)
      added.mockRestore()
    })

    // The lookup of the dataset is kept for the whole process: one that never ends would block every request.
    it.each(['GET /info', 'GET /accounts/TNO', `GET ${DATASET}`])(
      'fails when it drops the connection halfway through %s, and works again on the next call',
      async (key) => {
        api.overrides[key] = half('application/json', json, drop)
        expect(await errorOf(getDataset())).toMatchObject(STALLED)
        expect(vi.getTimerCount()).toBe(0)
        api.overrides = {}
        await expect(getDataset()).resolves.toMatchObject({ slug: 'editor' })
      },
    )

    it('fails when a SPARQL query gets no answer', async () => {
      mockState.real = true
      process.env.TRIPLY_DATASET = 'sparql'
      api.overrides['POST /sparql'] = silent
      expect((await errorOf(sparqlSelect('SELECT * {}'))).message).toContain('Timeout')
    })
  })
})
