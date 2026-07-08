<template>
  <router-view />
</template>

<script>
import { useRegelStore } from './stores/regel.js';
import { getTasksFromTriply, getSourceList } from './services/ApiServices.js'


export default {
  name: 'App',
  async mounted() {
    var store = useRegelStore()
    var availableTasks = await getTasksFromTriply()
    var availableSources = await getSourceList()
    store.$patch({
      availableTasksInTripleStore: availableTasks,
      availableSourcesInTripleStore: availableSources
    })
  }
}
</script>
