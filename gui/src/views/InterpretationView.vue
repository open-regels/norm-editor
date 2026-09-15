<script>
import SourceView from './SourceView.vue'
import FramesView from './FramesView.vue'

import AnnotationPanel from '../components/AnnotationPanel.vue'
import AnnotationList from '../components/AnnotationList.vue'
import AddingAnnotationToFramePanel from '../components/AddingAnnotationToFramePanel.vue'
import FrameEditorPanel from '../components/FrameEditorPanel.vue'
import InterpretationStatusBar from '../components/InterpretationStatusBar.vue'
import NlpModal from '../components/NlpModal.vue'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
    store: useRegelStore(),
    framesView: 'list', //either 'list' or 'network'
  }),
  name: 'InterpretationView',
  components: {
    FramesView,
    SourceView,
    AnnotationPanel,
    AnnotationList,
    AddingAnnotationToFramePanel,
    FrameEditorPanel,
    InterpretationStatusBar,
    NlpModal,
  },
  computed: {
    sourceViewIsCollapsed() {
      return this.store.$state.sourceViewIsCollapsed
    },
    gridColumns() {
      //the network needs more room than the list
      const source = this.sourceViewIsCollapsed ? '44px' : 'minmax(0, 5fr)'
      const frames = this.framesView == 'network' ? 'minmax(0, 5fr)' : 'minmax(260px, 3fr)'
      return `${source} ${frames} minmax(0, 5fr)`
    },
  },
}
</script>

<template>
  <div class="interpretation">
    <InterpretationStatusBar />
    <div class="interpretation__panes" :style="{ gridTemplateColumns: gridColumns }">
      <!-- source text: select passages here to create frames -->
      <div v-if="sourceViewIsCollapsed" class="interpretation__rail iou-pane">
        <q-btn
          flat
          round
          dense
          color="primary"
          icon="mdi-chevron-double-right"
          @click="store.sourceViewIsCollapsed = false"
        >
          <q-tooltip class="iou-tip">Show source text</q-tooltip>
        </q-btn>
        <div class="interpretation__rail-label">Source text</div>
      </div>
      <!-- kept mounted while hidden, so the displayed document and scroll position survive -->
      <SourceView v-show="!sourceViewIsCollapsed" />
      <!-- all frames in the interpretation -->
      <FramesView v-model:view="framesView" />
      <!-- the frame(s) being edited -->
      <FrameEditorPanel />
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

<style scoped lang="css">
/* fills the page below the two header bars (48px + 48px) and the page padding */
.interpretation {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: calc(100vh - 96px - 32px);
  min-height: 480px;
}

.interpretation__panes {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  gap: 12px;
}

.interpretation__rail {
  align-items: center;
  padding-top: 8px;
  cursor: default;
}

.interpretation__rail-label {
  margin-top: 12px;
  writing-mode: vertical-rl;
  font-size: 13px;
  font-weight: 700;
  color: var(--iou-text-light);
}

/* narrow screens: stack the panels and let the page scroll */
@media (max-width: 1100px) {
  .interpretation {
    height: auto;
  }
  .interpretation__panes {
    grid-template-columns: minmax(0, 1fr) !important;
    grid-auto-rows: minmax(420px, auto);
  }
  .interpretation__rail {
    flex-direction: row;
    padding: 4px 8px;
    min-height: 0;
  }
  .interpretation__rail-label {
    margin: 0 0 0 8px;
    writing-mode: horizontal-tb;
  }
}
</style>
