<!-- visualization of the interpretation: frames list, network of acts, details of the selected frame -->
<template>
  <div class="visualization">
    <FrameListView :selectedFrameId="selectedFrame?.id" @select="selectFrame" />
    <VisualizationPanel
      ref="network"
      :selectedFrameId="selectedFrame?.id"
      :highlightedFrameIds="highlightedFrameIds"
      @select="selectFrame"
    />
    <FrameDetailsPanel :frame="selectedFrame" @select="selectFrame" @hide="hideFrame" />
  </div>
</template>

<script>
import FrameListView from '../interpretation/FrameListView.vue'
import VisualizationPanel from './VisualizationPanel.vue'
import FrameDetailsPanel from '../../components/FrameDetailsPanel.vue'
import { usagesOf } from '../../helpers/frameRelations.js'
import { useRegelStore } from '../../stores/regel.js'

export default {
  name: 'VisualizationView',
  components: {
    FrameListView,
    VisualizationPanel,
    FrameDetailsPanel,
  },
  data: () => ({
    store: useRegelStore(),
  }),
  computed: {
    selectedFrame() {
      const frame = this.store.selectedNode?.frame
      //the frame may have been deleted since it was selected
      return frame && this.store.frames.some((f) => f.id == frame.id) ? frame : null
    },
    //frames whose nodes stay visible in the network while something is selected; null: show all
    highlightedFrameIds() {
      const frame = this.selectedFrame
      if (!frame) return null
      if (frame.typeId == 'fact') {
        return usagesOf(frame, this.store.frames).map((u) => u.frame.id)
      }
      const node = this.store.network?.nodes.find((n) => n.frame.id == frame.id)
      if (!node) return [frame.id]
      return [
        frame.id,
        ...node.incomingLinks.map((l) => l.source.frame.id),
        ...node.outgoingLinks.map((l) => l.target.frame.id),
      ]
    },
  },
  methods: {
    selectFrame(frame) {
      if (!frame) {
        this.store.selectedNode = null
        return
      }
      //acts and claim-duties are selected by their node in the network; facts have no node
      this.store.selectedNode = this.store.network?.nodes.find((n) => n.frame.id == frame.id) ?? { frame }
    },
    hideFrame(frame) {
      this.$refs.network.hideFrame(frame)
      this.store.selectedNode = null
    },
  },
}
</script>

<style scoped>
/* fills the page below the two header bars (48px + 48px) and the page padding */
.visualization {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr) minmax(300px, 380px);
  gap: 12px;
  height: calc(100vh - 96px - 32px);
  min-height: 480px;
}

@media (max-width: 1100px) {
  .visualization {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 360px 520px auto;
    height: auto;
  }
}
</style>
