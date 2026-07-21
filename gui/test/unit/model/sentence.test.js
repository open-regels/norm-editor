import { describe, it, expect } from 'vitest'
import { Sentence } from '../../../src/model/sentence.js'

function makeSentence(id, text = '', level = 1) {
  const s = new Sentence(id, `iri-${id}`, { id: 'doc-1' })
  s.level = level
  if (text) s.content = text
  return s
}

describe('Sentence', () => {
  it('content setter trims text and creates a snippet covering it', () => {
    const s = makeSentence('s1')
    s.content = '  hello world  '
    expect(s.text).toBe('hello world')
    expect(s.snippets).toHaveLength(1)
    expect(s.snippets[0].characterRange).toEqual([0, 'hello world'.length])
  })

  it('sentenceTreeAsList flattens the tree and skips empty sentences', () => {
    const root = makeSentence('root', '') // empty -> excluded
    const a = makeSentence('a', 'first')
    const b = makeSentence('b', 'second')
    const bChild = makeSentence('b1', 'nested')
    root.addChild(a)
    root.addChild(b)
    b.addChild(bChild)

    const list = root.sentenceTreeAsList
    expect(list.map((s) => s.id)).toEqual(['a', 'b', 'b1'])
  })

  it('selecting a sentence propagates the selection to all descendants', () => {
    const parent = makeSentence('p', 'p')
    const child = makeSentence('c', 'c')
    const grandchild = makeSentence('g', 'g')
    parent.addChild(child)
    child.addChild(grandchild)

    parent.selected = true
    expect(child.selected).toBe(true)
    expect(grandchild.selected).toBe(true)

    parent.selected = false
    expect(child.selected).toBe(false)
    expect(grandchild.selected).toBe(false)
  })

  it('a visible, expanded sentence makes its children visible', () => {
    const parent = makeSentence('p', 'p')
    const child = makeSentence('c', 'c')
    parent.addChild(child)

    parent.visible = true
    expect(child.visible).toBe(true)
  })

  it('collapsing a sentence hides its children even when it is visible', () => {
    const parent = makeSentence('p', 'p')
    const child = makeSentence('c', 'c')
    parent.addChild(child)

    parent.visible = true
    parent.collapsed = true
    expect(child.visible).toBe(false)

    // toggling collapse back on an expanded, visible parent re-shows children
    parent.toggleCollapse()
    expect(parent.collapsed).toBe(false)
    expect(child.visible).toBe(true)
  })
})
