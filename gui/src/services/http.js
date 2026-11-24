/**
 * Error thrown by `request` for non-OK responses (status = HTTP status) and for
 * network failures (status = 0). `body` holds the parsed error body, if any.
 */
export class ApiError extends Error {
  constructor(message, status = 0, body = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

async function readErrorBody(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

/**
 * The single HTTP client of the GUI. Resolves with the parsed response body
 * (`responseType` 'json' or 'text'); throws ApiError otherwise. Never shows
 * notifications: that is up to the caller.
 *
 * @param {string} path
 * @param {{ method?: string, json?: unknown, text?: string, contentType?: string,
 *           responseType?: 'json' | 'text' }} [options]
 */
export async function request(
  path,
  { method = 'GET', json, text, contentType, responseType = 'json' } = {},
) {
  const init = { method, headers: {} }
  if (json !== undefined) {
    init.body = JSON.stringify(json)
    init.headers['Content-Type'] = contentType ?? 'application/json; charset=UTF-8'
  } else if (text !== undefined) {
    init.body = text
    init.headers['Content-Type'] = contentType ?? 'text/plain'
  }

  let response
  try {
    response = await fetch(path, init)
  } catch (error) {
    throw new ApiError(error?.message ?? 'Network error', 0)
  }

  if (!response.ok) {
    const body = await readErrorBody(response)
    throw new ApiError(body?.message ?? body?.error ?? response.statusText, response.status, body)
  }

  return responseType === 'text' ? response.text() : response.json()
}
