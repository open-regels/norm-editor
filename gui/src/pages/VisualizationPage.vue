<template>
  <q-page class="fit">
    <VisualizationView />
  </q-page>
</template>

<script>
import { defineComponent } from 'vue'
import VisualizationView from '../views/visualization/VisualizationView.vue'

export default defineComponent({
  name: 'VisualizationPage',
  components: {
    VisualizationView,
  },
})
</script>
