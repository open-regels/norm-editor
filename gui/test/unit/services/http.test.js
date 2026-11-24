import { describe, it, expect, vi, afterEach } from 'vitest'
import { request, ApiError } from '../../../src/services/http.js'

function respond(body, { status = 200, statusText = '' } = {}) {
  const isText = typeof body === 'string'
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    json: async () => {
      if (isText) throw new SyntaxError('not json')
      return body
    },
    text: async () => (isText ? body : JSON.stringify(body)),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('request', () => {
  it('rejects with ApiError carrying status and the body message on a 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond({ message: 'x' }, { status: 500 })))
    const err = await request('/api/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(500)
    expect(err.message).toBe('x')
    expect(err.body).toEqual({ message: 'x' })
  })

  it('uses body.error when there is no message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond({ error: 'bad' }, { status: 400 })))
    await expect(request('/api/x')).rejects.toMatchObject({ status: 400, message: 'bad' })
  })

  it('falls back to statusText when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(respond('<html>', { status: 502, statusText: 'Bad Gateway' })),
    )
    await expect(request('/api/x')).rejects.toMatchObject({ status: 502, message: 'Bad Gateway' })
  })

  it('turns a network failure into ApiError with status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await request('/api/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(0)
    expect(err.message).toContain('Failed to fetch')
  })

  it('resolves a string for responseType text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond('@prefix a: <b> .')))
    await expect(request('/api/x', { responseType: 'text' })).resolves.toBe('@prefix a: <b> .')
  })

  it('resolves parsed JSON by default', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond({ a: 1 })))
    await expect(request('/api/x')).resolves.toEqual({ a: 1 })
  })

  it('sends a JSON body with a JSON content type and the method', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({}))
    vi.stubGlobal('fetch', fetchMock)
    await request('/api/x', { method: 'POST', json: { a: 1 } })
    const [path, init] = fetchMock.mock.calls[0]
    expect(path).toBe('/api/x')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"a":1}')
    expect(init.headers['Content-Type']).toMatch(/^application\/json/)
  })

  it('sends a text body with the given content type', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({}))
    vi.stubGlobal('fetch', fetchMock)
    await request('/api/x', { method: 'POST', text: 'ttl', contentType: 'text/turtle' })
    const [, init] = fetchMock.mock.calls[0]
    expect(init.body).toBe('ttl')
    expect(init.headers['Content-Type']).toBe('text/turtle')
  })
})
