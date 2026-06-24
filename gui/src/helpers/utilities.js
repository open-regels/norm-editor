/*
 * This function accepts as parameters the deployment information retrieved from environment variables.
 * The environment variables are redefined by Netlify, while deploying the production version. The function returns
 * a formatted message (HTML) containing the retrieved deployment information.
 */
function retrieveDeploymentInformation(repositoryUrl, branchInfo, lastCommitHash) {
  const urlToRender = `https://${repositoryUrl.split(':').join('/')}/-/tree/${branchInfo}`
  const commitUrl = `https://${repositoryUrl.split(':').join('/')}/-/commit/${lastCommitHash}`
  const message = `Welcome to the Norm editor! This version is based on the <a class='anchorTags' href='${urlToRender}' target='_blank'>${
    branchInfo
  }</a> branch.
    <br/>Commit hash: <a class='anchorTags' href='${commitUrl}' target='_blank'>${lastCommitHash.substring(
      0,
      9,
    )}</a>.`

  return message
}

/**
 * For each [word, type] pair, finds its start and end in the text and builds a
 * pending annotation. Skips 'None' types, but still advances the search position.
 * Used by the NLP recommendation modal to turn model predictions into reviewable
 * annotations.
 * @param {Array<[string, string]>} wordTypePairs - Array of [word, type]
 * @param {string} text - The full text containing the words in order
 * @returns {Array<{id: number, text: string, type: string, start: number, end: number, status: string}>}
 */
function buildAnnotations(wordTypePairs, text) {
  const annotations = []
  let searchStart = 0
  let id = 1

  for (const [word, type] of wordTypePairs) {
    // Skip if type is 'None'
    if (type === 'None') {
      // Still need to move searchStart forward
      const idx = text.indexOf(word, searchStart)
      if (idx !== -1) {
        searchStart = idx + word.length
      }
      continue
    }

    // Find the word in the text, starting from searchStart
    const idx = text.indexOf(word, searchStart)
    if (idx === -1) {
      // Word not found, skip
      console.warn(`Word "${word}" not found in text after position ${searchStart}`)
      continue
    }

    const start = idx
    const end = idx + word.length

    annotations.push({
      id: id++,
      text: word,
      type: type,
      start: start,
      end: end,
      status: 'pending',
    })

    // Move searchStart forward for the next word
    searchStart = end
  }

  return annotations
}

export { retrieveDeploymentInformation, buildAnnotations }
