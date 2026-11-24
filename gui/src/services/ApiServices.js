import { request } from './http.js'

// All functions resolve with the data callers use, or throw ApiError (see http.js).
// None of them shows a notification: callers own the user-facing message.

/** @returns {Promise<object>} the NLP prediction, e.g. `{ predicted_entities }` */
export function fetchNlpPrediction(text, model) {
  return request('/api/predict', { method: 'POST', json: { text, model } })
}

/**
 * Converts the JSON structure supported by the editor to RDF.
 * @param {string} dataset the interpretation as JSON string
 * @returns {Promise<string>} the RDF (TriG) text
 */
export function convertToRDF(dataset) {
  return request('/api/process_and_save', {
    method: 'POST',
    text: dataset,
    contentType: 'application/json',
    responseType: 'text',
  })
}

/**
 * Converts RDF text to the JSON structure used by the editor.
 * @returns {Promise<object>} the interpretation or source as JSON(-LD) object
 */
export function convertRDFToJSON(rdfString) {
  return request('/api/process_graph', {
    method: 'POST',
    text: rdfString,
    contentType: 'text/turtle',
  })
}

/** @returns {Promise<Array>} the sources available at TriplyDB */
export async function getSourceList() {
  return (await request('/api/getSources')).sources
}

/**
 * Retrieves a source from Triply by iri and converts it to JSON-LD.
 * @returns {Promise<object>} the source as JSON-LD object
 */
export async function getSourceFromTriply(iri) {
  const { source } = await request('/api/getSource', { method: 'POST', json: { iri } })
  return convertRDFToJSON(source)
}

/** @returns {Promise<Array>} the tasks available at TriplyDB */
export async function getTasksFromTriply() {
  return (await request('/api/getTasksFromTriply', { method: 'POST' })).tasks
}

/** @returns {Promise<string>} the task as RDF (turtle) text */
export async function getTaskFromTriply(iriQuery) {
  return (await request('/api/getTask', { method: 'POST', json: { iri: iriQuery } })).task
}

/** @returns {Promise<string>} the confirmation message of the backend */
export async function saveTask(taskInRdf) {
  return (await request('/api/saveTaskAtTriply', { method: 'POST', json: { task: taskInRdf } }))
    .message
}
