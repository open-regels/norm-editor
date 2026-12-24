import { describe, it, expect, vi } from 'vitest'
import { Readable } from 'node:stream'
import N3 from 'n3'
import { removeExistingGraphs } from '../../src/routes/tasks.js'
import { loadGraph } from '../../src/triply.js'

const { DataFactory } = N3
const { namedNode, quad } = DataFactory

// build a store holding one triple in each of the given named graphs
function storeWithGraphs(...graphIris) {
  const store = new N3.Store()
  for (const iri of graphIris) {
    store.addQuad(
      quad(namedNode(`${iri}#s`), namedNode(`${iri}#p`), namedNode(`${iri}#o`), namedNode(iri)),
    )
  }
  return store
}

describe('removeExistingGraphs', () => {
  it('drops quads belonging to graphs that already exist online', () => {
    const store = storeWithGraphs('http://ex.org/a', 'http://ex.org/b')

    removeExistingGraphs(store, ['http://ex.org/a'])

    const remaining = store.getGraphs().map((g) => g.value)
    expect(remaining).toEqual(['http://ex.org/b'])
    expect(store.getQuads(null, null, null, namedNode('http://ex.org/a'))).toHaveLength(0)
    expect(store.getQuads(null, null, null, namedNode('http://ex.org/b'))).toHaveLength(1)
  })

  it('keeps everything when no graph overlaps with the online set', () => {
    const store = storeWithGraphs('http://ex.org/a', 'http://ex.org/b')
    removeExistingGraphs(store, ['http://ex.org/other'])
    expect(store.size).toBe(2)
  })

  it('empties the store when every graph already exists online', () => {
    const store = storeWithGraphs('http://ex.org/a', 'http://ex.org/b')
    removeExistingGraphs(store, ['http://ex.org/a', 'http://ex.org/b'])
    expect(store.size).toBe(0)
  })

  it('returns the same store instance it was given', () => {
    const store = storeWithGraphs('http://ex.org/a')
    expect(removeExistingGraphs(store, [])).toBe(store)
  })
})

describe('loadGraph', () => {
  it('fetches a graph by iri and resolves it to a store', async () => {
    const quads = storeWithGraphs('http://ex.org/graph').getQuads()
    const getGraph = vi.fn().mockResolvedValue({ toStream: async () => Readable.from(quads) })
    const dataset = { getGraph }

    const result = await loadGraph(dataset, 'http://ex.org/graph')

    expect(getGraph).toHaveBeenCalledWith('http://ex.org/graph')
    expect(result.getQuads()).toEqual(quads)
  })
})
