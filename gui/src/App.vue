<template>
  <router-view />
</template>

<script>
import { useRegelStore } from './stores/regel.js'

export default {
  name: 'App',
  async mounted() {
    const store = useRegelStore()
    // each reader shows its own error notification and leaves the state untouched on failure
    await Promise.all([
      store.readAvailableTasksInTripleStore(),
      store.readAvailableSourcesInTripleStore(),
    ])
  },
}
</script>
