import { describe, it, expect } from 'vitest'
import { Snippet } from '../../../src/model/snippet.js'

// Snippet reads `_text` and a few identifiers off its sentence; a plain object
// is enough to stand in for one.
function fakeSentence(text) {
  return {
    _text: text,
    id: 'sentence-1',
    iri: 'iri-1',
    sourceDocument: { id: 'doc-1' },
  }
}

describe('Snippet', () => {
  it('exposes the substring of the sentence for its character range', () => {
    const sentence = fakeSentence('The quick brown fox')
    expect(new Snippet(sentence, [4, 9]).text).toBe('quick')
  })

  it('has a unique id per instance', () => {
    const sentence = fakeSentence('abc')
    expect(new Snippet(sentence, [0, 3]).id).not.toBe(new Snippet(sentence, [0, 3]).id)
  })

  it('addAnnotation appends immutably', () => {
    const snippet = new Snippet(fakeSentence('abc'), [0, 3])
    const before = snippet.annotations
    const annotation = { id: 'a1' }
    snippet.addAnnotation(annotation)
    expect(snippet.annotations).toEqual([annotation])
    expect(snippet.annotations).not.toBe(before) // new array reference
  })

  it('deleteAnnotation removes the annotation with the matching id', () => {
    const snippet = new Snippet(fakeSentence('abc'), [0, 3])
    snippet.addAnnotation({ id: 'a1' })
    snippet.addAnnotation({ id: 'a2' })
    snippet.deleteAnnotation({ id: 'a1' })
    expect(snippet.annotations.map((a) => a.id)).toEqual(['a2'])
  })

  it('toFlatObject serialises identifiers, range and text', () => {
    const snippet = new Snippet(fakeSentence('The quick brown fox'), [4, 9])
    expect(snippet.toFlatObject()).toEqual({
      documentId: 'doc-1',
      sentenceId: 'sentence-1',
      sentenceIri: 'iri-1',
      characterRange: [4, 9],
      text: 'quick',
    })
  })
})
