import { describe, it, expect, vi } from 'vitest'
import { buildAnnotations, retrieveDeploymentInformation } from '../../../src/helpers/utilities.js'

describe('buildAnnotations', () => {
  it('locates each word and records its character range', () => {
    const result = buildAnnotations(
      [
        ['quick', 'speed'],
        ['fox', 'animal'],
      ],
      'The quick brown fox',
    )
    expect(result).toEqual([
      { id: 1, text: 'quick', type: 'speed', start: 4, end: 9, status: 'pending' },
      { id: 2, text: 'fox', type: 'animal', start: 16, end: 19, status: 'pending' },
    ])
  })

  it("skips 'None' types but still advances past the word", () => {
    // both "sat" occur; the None-typed first one must be consumed so the second
    // annotation binds to the later occurrence
    const result = buildAnnotations(
      [
        ['sat', 'None'],
        ['sat', 'verb'],
      ],
      'sat down then sat again',
    )
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ text: 'sat', type: 'verb', start: 14, end: 17 })
  })

  it('warns and skips words that are not found', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = buildAnnotations([['dog', 'animal']], 'The quick brown fox')
    expect(result).toEqual([])
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('matches repeated words in order rather than always the first occurrence', () => {
    const result = buildAnnotations(
      [
        ['la', 'x'],
        ['la', 'y'],
      ],
      'la la',
    )
    expect(result.map((a) => a.start)).toEqual([0, 3])
  })
})

describe('retrieveDeploymentInformation', () => {
  it('builds branch and commit links and shows a 9-char short hash', () => {
    const html = retrieveDeploymentInformation(
      'git.example.com:group/repo',
      'main',
      '0123456789abcdef',
    )
    expect(html).toContain('https://git.example.com/group/repo/-/tree/main')
    expect(html).toContain('https://git.example.com/group/repo/-/commit/0123456789abcdef')
    expect(html).toContain('>main</a>')
    expect(html).toContain('>012345678</a>') // first 9 chars of the hash
  })
})
