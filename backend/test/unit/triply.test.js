import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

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
const { getDataset, sparqlSelect, resetTriplyForTests } = await import('../../src/triply.js')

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
