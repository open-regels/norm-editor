<!-- network of acts and claim-duties: an arrow from act A to act B means A creates something B needs -->
<template>
  <section class="iou-pane">
    <div class="iou-pane__head">
      <q-icon name="mdi-graph-outline" size="20px" color="primary" />
      <div class="column no-wrap" style="min-width: 0">
        <div class="iou-pane__title">Network</div>
        <div class="iou-pane__subtitle">{{ summary }}</div>
      </div>
      <q-space />
      <template v-if="nodes.length > 0">
        <q-btn
          v-if="hiddenCount > 0"
          flat
          dense
          no-caps
          size="sm"
          color="primary"
          icon="mdi-eye-outline"
          :label="`Show ${hiddenCount} hidden`"
          @click="rebuildNetwork({ keepHidden: false })"
        />
        <q-btn-group flat class="network-tools">
          <q-btn flat dense color="grey-8" icon="mdi-minus" @click="$refs.diagram.zoomBy(1 / 1.3)">
            <q-tooltip class="iou-tip">Zoom out</q-tooltip>
          </q-btn>
          <q-btn flat dense color="grey-8" icon="mdi-plus" @click="$refs.diagram.zoomBy(1.3)">
            <q-tooltip class="iou-tip">Zoom in</q-tooltip>
          </q-btn>
          <q-btn flat dense color="grey-8" icon="mdi-fit-to-screen-outline" @click="$refs.diagram.fit()">
            <q-tooltip class="iou-tip">Fit to view</q-tooltip>
          </q-btn>
          <q-btn flat dense color="grey-8" icon="mdi-auto-fix" @click="$refs.diagram.relayout()">
            <q-tooltip class="iou-tip">Rearrange: forget moved nodes and lay out again</q-tooltip>
          </q-btn>
        </q-btn-group>
      </template>
    </div>

    <div class="iou-pane__body network-body">
      <template v-if="network && nodes.length > 0">
        <NodeLinkDiagram
          ref="diagram"
          :nodes="nodes"
          :links="links"
          :selectedFrameId="selectedFrameId"
          :highlightedFrameIds="highlightedFrameIds"
          @select="$emit('select', $event ? $event.frame : null)"
        />

        <div class="network-hint">Click a node for details · drag to move · scroll to zoom</div>

        <div class="network-legend" aria-label="Legend">
          <div class="network-legend__item">
            <svg width="16" height="16"><circle cx="8" cy="8" r="6" :fill="colors.act" /></svg>
            Act
          </div>
          <div class="network-legend__item">
            <svg width="16" height="16"><rect x="2.5" y="2.5" width="11" height="11" rx="1" :fill="colors.claim_duty" /></svg>
            Claim-duty
          </div>
          <div class="network-legend__item">
            <svg width="28" height="16">
              <line x1="2" y1="8" x2="20" y2="8" stroke="#8a8a8a" stroke-width="1.5" />
              <path d="M 18 4 L 26 8 L 18 12 z" fill="#8a8a8a" />
            </svg>
            creates something the next act needs
          </div>
        </div>
      </template>

      <div v-else class="iou-empty">
        <q-icon name="mdi-graph-outline" size="48px" />
        <p class="q-mt-md">
          The network shows the acts and claim-duties of the interpretation, and how they depend on each
          other. There are none yet.
        </p>
        <q-btn
          outline
          color="primary"
          icon="mdi-thought-bubble-outline"
          label="Interpret sources"
          @click="$router.push({ name: 'interpretation' })"
        />
      </div>
    </div>
  </section>
</template>

<script>
import NodeLinkDiagram from '../../components/NodeLinkDiagram.vue'
import { Network } from '../../model/viz/network.js' // class for storing data on nodes and links
import { hexColors } from '../../helpers/config.js'
import { useRegelStore } from '../../stores/regel.js'

const plural = (n, word) => `${n} ${word}${n == 1 ? '' : 's'}`

export default {
  props: {
    selectedFrameId: String,
    highlightedFrameIds: Array,
  },
  emits: ['select'],
  data: () => ({
    store: useRegelStore(),
    colors: hexColors,
    nodes: [], //reactive,
    links: [], //reactive
    hiddenFrameIds: [], //frames the user hid from the network
  }),
  components: {
    NodeLinkDiagram,
  },
  created() {
    //frames may have changed since the network was last built, e.g. in the interpretation view
    this.rebuildNetwork({ keepHidden: false })
  },
  computed: {
    frames() {
      return this.store.frames
    },
    network() {
      return this.store.network
    },
    nodesInNetwork() {
      return this.store.network ? this.store.network.nodes : []
    },
    relationFrames() {
      return this.frames.filter((f) => ['act', 'claim_duty'].includes(f.typeId))
    },
    hiddenCount() {
      return this.relationFrames.filter((f) => this.hiddenFrameIds.includes(f.id)).length
    },
    summary() {
      const acts = this.relationFrames.filter((f) => f.typeId == 'act').length
      const claimDuties = this.relationFrames.length - acts
      return [
        plural(acts, 'act'),
        plural(claimDuties, 'claim-duty').replace('claim-dutys', 'claim-duties'),
        plural(this.links.length, 'dependency').replace('dependencys', 'dependencies'),
      ].join(' · ')
    },
  },
  methods: {
    //build the network from the frames again, keeping the positions of nodes that were already there
    rebuildNetwork({ keepHidden }) {
      const previous = this.store.network
      const network = new Network(this.frames)
      const previousNodes = new Map((previous?.nodes ?? []).map((n) => [n.frame.id, n]))

      if (keepHidden) {
        this.relationFrames
          .filter((f) => this.hiddenFrameIds.includes(f.id))
          .forEach((f) => network.deleteNode(f))
      } else {
        this.hiddenFrameIds = []
      }
      network.nodes.forEach((n) => {
        const old = previousNodes.get(n.frame.id)
        if (old && old.x !== undefined) {
          Object.assign(n, { x: old.x, y: old.y, fx: old.fx, fy: old.fy, sticky: old.sticky })
        }
      })

      //nothing changed: reuse the stored layout instead of running the simulation again
      const linkKey = (net) =>
        net.links.map((l) => `${l.source.frame.id}>${l.target.frame.id}`).sort().join()
      network.simulated =
        !!previous?.simulated &&
        network.nodes.length == previous.nodes.length &&
        network.nodes.every((n) => previousNodes.get(n.frame.id)?.x !== undefined) &&
        linkKey(network) == linkKey(previous)

      this.store.setNetwork(network)
      this.nodes = network.nodes
      this.links = network.links
    },
    hideFrame(frame) {
      this.hiddenFrameIds.push(frame.id)
      this.network.deleteNode(frame)
    },
  },
  watch: {
    nodesInNetwork() {
      this.nodes = this.network.nodes
      this.links = this.network.links
    },
    frames() {
      this.rebuildNetwork({ keepHidden: true })
    },
  },
}
</script>

<style scoped>
.network-body {
  position: relative;
  overflow: hidden;
  background: #fafafa;
}

.network-tools {
  border: 1px solid var(--iou-border);
  border-radius: 4px;
}

.network-hint,
.network-legend {
  position: absolute;
  left: 12px;
  padding: 4px 10px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: var(--iou-shadow-z1);
  font-size: 12px;
  color: var(--iou-text-light);
  pointer-events: none;
}

.network-hint {
  top: 12px;
}

.network-legend {
  bottom: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  max-width: calc(100% - 24px);
  color: var(--iou-text);
}

.network-legend__item {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
