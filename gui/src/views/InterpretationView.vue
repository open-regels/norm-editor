<script>
import SourceView from './SourceView.vue'
import FramesView from './FramesView.vue'

import AnnotationPanel from '../components/AnnotationPanel.vue'
import AnnotationList from '../components/AnnotationList.vue'
import AddingAnnotationToFramePanel from '../components/AddingAnnotationToFramePanel.vue'
import NlpModal from '../components/NlpModal.vue'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
    store: useRegelStore(),
  }),
  name: 'InterpretationView',
  components: {
    FramesView,
    SourceView,
    AnnotationPanel,
    AnnotationList,
    AddingAnnotationToFramePanel,
    NlpModal,
  },
  computed: {
    sourceViewIsCollapsed() {
      return this.store.$state.sourceViewIsCollapsed
    },
  },
}
</script>

<template>
  <div>
    <!-- main content of the card -->
    <!-- source view column -->
    <div class="row">
      <div v-show="!sourceViewIsCollapsed" class="col-5">
        <SourceView />
      </div>
      <div class="col-auto">
        <q-btn
          round
          size="xs"
          :icon="sourceViewIsCollapsed ? 'mdi-arrow-expand-right' : 'mdi-arrow-collapse-left'"
          @click="this.store.sourceViewIsCollapsed = !this.store.sourceViewIsCollapsed"
        ></q-btn>
      </div>
      <div class="col">
        <div>
          <FramesView />
        </div>
      </div>
    </div>
  </div>
  <!-- panel that appears when a new annotation is made by selecting source text -->
  <AnnotationPanel />
  <!-- panel that appears when existing annotation(s) have been clicked in the source text -->
  <AnnotationList />
  <!-- panel that appears when user is adding an annotation to a frame -->
  <AddingAnnotationToFramePanel />
  <!-- NLP recommendation review modal (opens when applyNlpToSource is triggered) -->
  <NlpModal />
</template>

<style scoped lang="css"></style>
