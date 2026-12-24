import { describe, expect, it } from 'vitest'
import { REPO_URL, buildLine, commitUrl } from '../../../src/helpers/repository.js'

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

describe('buildLine', () => {
  const sha = '2a625d0000000000000000000000000000000000'
  const build = { sha, run: '21', runId: '51638727735' }
  const releases = [{ version: '2026.12.05' }, { version: '2026.12.04' }]

  it('names the newest release, the commit and the run, with links', () => {
    expect(buildLine({ build, releases })).toEqual({
      release: 'v2026.12.05',
      build: {
        sha,
        shortSha: '2a625d0',
        commitUrl: `https://github.com/open-regels/norm-editor/commit/${sha}`,
        run: '21',
        runUrl: 'https://github.com/open-regels/norm-editor/actions/runs/51638727735',
      },
      label: null,
    })
  })

  it('says unreleased when the build has commits after the last release', () => {
    expect(buildLine({ build, releases: [{ version: 'Unreleased' }] }).release).toBe('unreleased')
  })

  it('says local build for a changelog made on a developer machine', () => {
    expect(buildLine({ build: null, releases })).toEqual({
      release: 'v2026.12.05',
      build: null,
      label: 'local build',
    })
  })

  it('says local build in development without a changelog', () => {
    expect(buildLine(null, { dev: true })).toEqual({
      release: null,
      build: null,
      label: 'local build',
    })
  })

  it('does not call a deployed site a local build when its changelog cannot be read', () => {
    expect(buildLine(null, { dev: false }).label).toBe('build unknown')
  })
})
