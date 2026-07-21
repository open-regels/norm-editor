import { defineConfig } from 'vitest/config'

// Backend tests: route-level integration tests (supertest against the exported
// Express app, with the TriplyDB and SuperAgent clients mocked) plus unit tests
// for the extracted helpers. Pure Node, so the default 'node' environment fits.
export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    environment: 'node',
  },
})
