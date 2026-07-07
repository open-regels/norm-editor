<template>
  <q-page class="q-pa-md bg-grey-1">
    <div class="row justify-center">
      <SourceCollectionView />
    </div>
  </q-page>
</template>

<script>
import { defineComponent } from 'vue'
import SourceCollectionView from '../views/SourceCollectionView.vue'

export default defineComponent({
  name: 'SourceCollectionPage',
  components: {
    SourceCollectionView,
  },
})
</script>