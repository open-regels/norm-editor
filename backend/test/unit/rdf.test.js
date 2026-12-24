import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import N3 from 'n3'
import { PREFIXES, storeToString } from '../../src/rdf.js'

const namespaces = JSON.parse(
  readFileSync(new URL('../../../contracts/namespaces.json', import.meta.url), 'utf8'),
)

describe('PREFIXES', () => {
  it('matches contracts/namespaces.json', () => {
    expect(PREFIXES).toEqual(namespaces)
  })
})

describe('storeToString', () => {
  const { namedNode, quad } = N3.DataFactory
  const store = new N3.Store([
    quad(
      namedNode('http://ontology.tno.nl/normengineering/flint#a'),
      namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'),
      namedNode('http://ontology.tno.nl/normengineering/flint#Act'),
      namedNode('http://ex.org/g'),
    ),
  ])

  it('resolves Turtle with the flint prefix', async () => {
    const out = await storeToString(store, 'text/turtle')
    expect(out).toContain('@prefix flint:')
    expect(out).toContain('flint:NotAnAct')
  })

  it('resolves TriG including the graph name', async () => {
    const out = await storeToString(store, 'application/trig')
    expect(out).toContain('<http://ex.org/g>')
  })
})
