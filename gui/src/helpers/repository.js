// The public repository. The repository buttons and the commit hashes in the
// changelog link here.
export const REPO_URL = 'https://github.com/open-regels/norm-editor'

export function commitUrl(hash) {
  return `${REPO_URL}/commit/${hash}`
}
