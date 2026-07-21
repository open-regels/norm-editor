import { describe, it, expect } from 'vitest'
import {
  getStyleForSentenceFormat,
  getHeaderStylingNoIndent,
} from '../../../src/helpers/sourceFormatting.js'

// `level` is 1-based in the model (root is 1, its children display at level 0).
function node({ level, isHeader = false, childCount = 0 }) {
  return { level, isHeader, children: new Array(childCount).fill(null) }
}

describe('getStyleForSentenceFormat', () => {
  it('styles a top-level header with children in bold at 14pt, no indent', () => {
    const style = getStyleForSentenceFormat(node({ level: 1, isHeader: true, childCount: 2 }))
    expect(style).toEqual({ marginLeft: '0pt', fontSize: '14pt', fontWeight: 'bold' })
  })

  it('indents a deeper header and shrinks the font at level 3', () => {
    const style = getStyleForSentenceFormat(node({ level: 3, isHeader: true, childCount: 1 }))
    expect(style).toEqual({ marginLeft: '20pt', fontSize: '12pt', fontWeight: 'bold' })
  })

  it('gives a childless leaf the default font plus extra indent to align it', () => {
    // level 2 -> depth 1 -> 10pt indent, +24pt because it has no expand/collapse button
    const style = getStyleForSentenceFormat(node({ level: 2, isHeader: false, childCount: 0 }))
    expect(style).toEqual({ marginLeft: '34pt', fontSize: '11pt', fontWeight: 'normal' })
  })

  it('treats a header with no children as body text', () => {
    const style = getStyleForSentenceFormat(node({ level: 1, isHeader: true, childCount: 0 }))
    expect(style.fontWeight).toBe('normal')
    expect(style.fontSize).toBe('11pt')
  })
})

describe('getHeaderStylingNoIndent', () => {
  it('applies the header font but omits marginLeft', () => {
    const style = getHeaderStylingNoIndent(node({ level: 1, isHeader: true, childCount: 2 }))
    expect(style).toEqual({ fontSize: '14pt', fontWeight: 'bold' })
    expect(style.marginLeft).toBeUndefined()
  })

  it('falls back to default styling for non-headers', () => {
    const style = getHeaderStylingNoIndent(node({ level: 2, isHeader: false, childCount: 0 }))
    expect(style).toEqual({ fontSize: '11pt', fontWeight: 'normal' })
  })
})
