import { describe, expect, it } from 'vitest'
import { REPO_URL, commitUrl } from '../../../src/helpers/repository.js'

describe('repository links', () => {
  it('points at the repository on GitHub', () => {
    expect(REPO_URL).toBe('https://github.com/open-regels/norm-editor')
  })

  it('links a commit by its full hash', () => {
    expect(commitUrl('2e4ccee7311aea805615c78a14dbe77d836d4a80')).toBe(
      'https://github.com/open-regels/norm-editor/commit/2e4ccee7311aea805615c78a14dbe77d836d4a80',
    )
  })
})
