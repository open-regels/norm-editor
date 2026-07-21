import { defineConfig } from 'vitest/config'

// Unit tests for the GUI's pure-logic layer (model/ and helpers/). These need no
// DOM or Quasar runtime, so the default 'node' environment is enough and fast.
// Component tests, if added later, would need environment: 'jsdom' plus
// @vue/test-utils and the Quasar test plugin.
export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.js'],
    environment: 'node',
  },
})
