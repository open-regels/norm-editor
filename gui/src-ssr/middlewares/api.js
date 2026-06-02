// API proxying is handled by the nginx sidecar — see infra/resources.bicep.
import { defineSsrMiddleware } from '#q-app/wrappers'

export default defineSsrMiddleware(() => {})
