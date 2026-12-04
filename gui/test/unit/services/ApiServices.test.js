import { describe, it, expect, vi, afterEach } from 'vitest'
import { getTaskFromTriply } from '../../../src/services/ApiServices.js'
import { ApiError } from '../../../src/services/http.js'

function respond(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('getTaskFromTriply', () => {
  it('returns the task from an object response and posts the iri', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({ message: 'ok', task: '@prefix a: <b> .' }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getTaskFromTriply('http://x/task')).resolves.toBe('@prefix a: <b> .')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/getTask')
    expect(fetchMock.mock.calls[0][1].body).toBe('{"iri":"http://x/task"}')
  })

  it('throws ApiError on a 502 { message } response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond({ message: 'triply down' }, 502)))
    const err = await getTaskFromTriply('http://x/task').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(502)
    expect(err.message).toBe('triply down')
  })
})
