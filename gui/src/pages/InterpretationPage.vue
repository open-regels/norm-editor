<template>
  <q-page class="q-pa-md bg-grey-1">
    <InterpretationView />
  </q-page>
</template>

<script>
import { defineComponent } from 'vue'
import InterpretationView from '../views/InterpretationView.vue'

export default defineComponent({
  name: 'InterpretationPage',
  components: {
    InterpretationView,
  },
})
</script>
