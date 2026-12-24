// The public repository. The repository buttons and the commit hashes in the
// changelog link here.
export const REPO_URL = 'https://github.com/open-regels/norm-editor'

export function commitUrl(hash) {
  return `${REPO_URL}/commit/${hash}`
}

// What the header shows of this build. `changelog` is changelog.json, or null when
// it could not be read: normal in development, where nothing makes it by itself.
// `build` is null when there is no commit and run to name; `label` then says why.
export function buildLine(changelog, { dev = false } = {}) {
  const version = changelog?.releases?.[0]?.version
  const build = changelog?.build
  return {
    release: !version ? null : version === 'Unreleased' ? 'unreleased' : `v${version}`,
    build: build
      ? {
          sha: build.sha,
          shortSha: build.sha.slice(0, 7),
          commitUrl: commitUrl(build.sha),
          run: build.run,
          runUrl: `${REPO_URL}/actions/runs/${build.runId}`,
        }
      : null,
    label: build ? null : changelog || dev ? 'local build' : 'build unknown',
  }
}
