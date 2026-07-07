<template>
  <q-page class="q-pa-md bg-grey-1">
    <div class="row justify-center">
      <TaskDefinitionView />
    </div>
  </q-page>
</template>

<script>
import { defineComponent } from 'vue'
import TaskDefinitionView from '../views/TaskDefinitionView.vue'

export default defineComponent({
  name: 'TaskDefinitionPage',
  components: {
    TaskDefinitionView,
  },
})
</script>