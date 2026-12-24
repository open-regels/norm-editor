import http from 'node:http'
import { gzipSync } from 'node:zlib'

export const TOKEN = 'test-token'

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(JSON.stringify(body))
}

const readBody = async (req) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

// A TriplyDB API on localhost with the account TNO and its dataset editor, for tests that run
// the real client. `graphs` maps graph names to TriG. The list of graphs comes in pages of two.
// A handler in `overrides`, keyed on '<method> <path>', answers instead of the normal one.
export async function startFakeTriplyDb({ graphs = {} } = {}) {
  const api = { url: null, requests: [], overrides: {}, uploads: [] }
  const names = Object.keys(graphs)
  const dataset = '/datasets/TNO/editor'
  const job = `${dataset}/jobs/job-1`

  const routes = {
    'GET /info': (req, res) => json(res, 200, { apiUrl: api.url, version: '26.12.200' }),
    'GET /accounts/TNO': (req, res) => json(res, 200, { type: 'org', accountName: 'TNO', uid: 'a1' }),
    [`GET ${dataset}`]: (req, res) => json(res, 200, { id: 'd1', name: 'editor', statements: 0 }),
    [`GET ${dataset}/graphs`]: (req, res, url) => {
      const page = Number(url.searchParams.get('page') ?? 1)
      const headers = page * 2 < names.length
        ? { Link: `<${api.url}${dataset}/graphs?page=${page + 1}>; rel="next"` }
        : {}
      const list = names.map((graphName, i) => ({ graphName, id: `g${i}`, numberOfStatements: 1 }))
      json(res, 200, list.slice((page - 1) * 2, page * 2), headers)
    },
    [`GET ${dataset}/download.trig.gz`]: (req, res, url) => {
      res.writeHead(200, { 'Content-Type': 'application/gzip' })
      res.end(gzipSync(graphs[url.searchParams.get('graph')]))
    },
    // An upload: make a job, send the file to it with the tus protocol, start it, ask for its status.
    [`POST ${dataset}/jobs`]: (req, res) => json(res, 200, { jobId: 'job-1', datasetId: 'd1', status: 'created' }),
    [`POST ${job}/add`]: (req, res) => {
      res.writeHead(201, { Location: `${api.url}${job}/add/file-1`, 'Tus-Resumable': '1.0.0' })
      res.end()
    },
    [`PATCH ${job}/add/file-1`]: (req, res, url, body) => {
      api.uploads.push(body.toString('utf8'))
      const offset = Number(req.headers['upload-offset']) + body.length
      res.writeHead(204, { 'Upload-Offset': String(offset), 'Tus-Resumable': '1.0.0' })
      res.end()
    },
    [`POST ${job}/start`]: (req, res) => json(res, 200, { jobId: 'job-1', datasetId: 'd1', status: 'indexing' }),
    [`GET ${job}`]: (req, res) => json(res, 200, { jobId: 'job-1', datasetId: 'd1', status: 'finished' }),
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, api.url)
    const key = `${req.method} ${url.pathname}`
    const body = await readBody(req)
    api.requests.push({ key, authorization: req.headers.authorization })
    if (api.overrides[key]) return api.overrides[key](req, res, url, body)
    if (!routes[key]) return json(res, 404, { message: 'Not found.' })
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(res, 401, { message: 'Invalid token.' })
    routes[key](req, res, url, body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  api.url = `http://127.0.0.1:${server.address().port}`

  api.count = (key) => api.requests.filter((r) => r.key === key).length
  api.close = () => new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections()
  })
  return api
}
