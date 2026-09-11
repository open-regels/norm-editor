import { defineBoot } from '#q-app/wrappers'

// Roboto itself comes from the 'roboto-font' extra in quasar.config.js;
// Roboto Mono (hashes, versions) is self-hosted here, so no Google Fonts request
import '@fontsource/roboto-mono/400.css'
import '@fontsource/roboto-mono/700.css'

// the imports above are all that's needed; nothing to install on the app
export default defineBoot(() => {})
