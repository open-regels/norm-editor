<template>
  <div class="diagram fit" ref="container" @mousemove="handleMouseMove($event)" @mouseup="handleMouseUp($event)">
    <svg :width="width" :height="height" ref="svg">
      <rect :width="width" :height="height" fill="#fafafa" @click="$emit('select', null)" />
      <defs>
        <marker
          v-for="(color, name) in arrowColors"
          :key="name"
          :id="`arrow-${name}`"
          viewBox="0 0 20 20"
          refX="14"
          refY="10"
          markerWidth="10"
          markerHeight="10"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 20 10 L 0 20 z" :fill="color" />
        </marker>
      </defs>
      <g ref="network">
        <g :transform="`translate(${width / 2},${height / 2})`">
          <g id="links">
            <path
              v-for="link in linkPositions"
              :key="link.id"
              :d="getCurvedPath(link.source.x, link.source.y, link.target.x, link.target.y, link.directed)"
              :stroke="arrowColors[linkState(link)]"
              :stroke-width="linkState(link) == 'highlighted' ? 2.5 : 1.5"
              fill="none"
              :marker-end="link.directed ? `url(#arrow-${linkState(link)})` : ''"
            />
          </g>
          <g id="nodes">
            <g
              v-for="node in nodePositions"
              :key="node.id"
              :transform="`translate(${node.x},${node.y})`"
              @mousedown="handleMouseDown($event, node)"
            >
              <NodePanel
                :node="node"
                :selected="node.frame.id == selectedFrameId"
                :dimmed="highlightedFrameIds != null && !highlightedFrameIds.includes(node.frame.id)"
              />
            </g>
          </g>
        </g>
      </g>
    </svg>
  </div>
</template>

<script>
import {
  initSimulation,
  restartSimulation,
  positionsUpdated,
  stopSimulation,
} from '../helpers/forceSimulation.js'
import NodePanel from './NodePanel.vue'
import { select } from 'd3-selection'
import { zoom, zoomIdentity } from 'd3-zoom'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
    store: useRegelStore(),
    nodePositions: [],
    linkPositions: [],
    width: 0,
    height: 0,
    draggedNode: null,
    draggedDistance: 0,
    currentZoomLevel: 1,
    arrowColors: {
      normal: '#8a8a8a',
      highlighted: '#e17000',
      dimmed: '#e2e2e2',
    },
    arrowSize: 22,
    zoomBehaviour: null,
    userHasZoomed: false, //once the user zooms or pans, stop fitting the network automatically
  }),
  props: {
    nodes: Array,
    links: Array,
    selectedFrameId: String, //frame whose node is drawn as selected
    highlightedFrameIds: Array, //frames whose nodes stay visible; others are dimmed. null: none dimmed
  },
  emits: ['select'],
  mounted() {
    this.setSize()
    //resize in the next frame, so the svg's new size does not trigger the observer in the same frame
    this.resizeObserver = new ResizeObserver(() => requestAnimationFrame(() => this.setSize()))
    this.resizeObserver.observe(this.$refs.container)
    this.initZoom()

    //handle event coming from forceSimulation when node positions have been calculated
    this.onPositionsUpdated = (network) => {
      this.nodePositions = [...network.nodePositions]
      this.linkPositions = [...network.linkPositions]
      if (network.isFinal) {
        if (this.store.network) {
          this.store.network.simulated = true
        }
        if (!this.userHasZoomed) {
          this.fit()
        }
      }
    }
    positionsUpdated.on('change', this.onPositionsUpdated)

    // Only run simulation if not already simulated
    if (!this.store.network || !this.store.network.simulated) {
      initSimulation()
      restartSimulation(this.nodes, this.links)
    } else {
      // Just use the stored positions
      this.nodePositions = this.nodes
      this.linkPositions = this.links
    }
    // if there is a saved zoom, apply it
    if (this.store.networkZoomTransform) {
      const t = this.store.networkZoomTransform
      select(this.$refs.svg).call(this.zoomBehaviour.transform, zoomIdentity.translate(t.x, t.y).scale(t.k))
      //keep the saved view, unless the network changed and is laid out again
      this.userHasZoomed = !!this.store.network?.simulated
    } else if (this.store.network?.simulated) {
      this.$nextTick(() => this.fit())
    }
  },
  beforeUnmount() {
    positionsUpdated.off('change', this.onPositionsUpdated)
    this.resizeObserver?.disconnect()
    stopSimulation()
  },
  components: {
    NodePanel,
  },
  methods: {
    initZoom() {
      this.zoomBehaviour = zoom()
        .scaleExtent([0.2, 4])
        .on('zoom', (e) => {
          //sourceEvent is only set for zooms and pans done by the user
          if (e.sourceEvent) {
            this.userHasZoomed = true
          }
          this.currentZoomLevel = e.transform.k
          select(this.$refs.network).attr('transform', e.transform)
          this.store.setNetworkZoom(e.transform)
        })
      select(this.$refs.svg).call(this.zoomBehaviour).on('dblclick.zoom', null)
    },
    setSize() {
      //the component may have been unmounted before a deferred resize runs
      if (!this.$refs.container) return
      const bbox = this.$refs.container.getBoundingClientRect()
      if (bbox.width > 0 && bbox.height > 0) {
        this.width = bbox.width
        this.height = bbox.height
      }
    },
    zoomBy(factor) {
      this.userHasZoomed = true
      select(this.$refs.svg).call(this.zoomBehaviour.scaleBy, factor)
    },
    //zoom and pan so all nodes, including their labels, are in view
    fit() {
      if (this.nodePositions.length == 0 || this.width == 0) return
      //vertical padding leaves room for the hint and legend drawn on top of the network
      const [paddingX, paddingY] = [40, 64]
      const labelWidth = 7 //approximate width per character of a node label
      const xs = this.nodePositions.flatMap((n) => [
        n.x - 20,
        n.x + 20 + Math.min(n.frame.shortName.length, 40) * labelWidth,
      ])
      const ys = this.nodePositions.flatMap((n) => [n.y - 20, n.y + 24])
      const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      const k = Math.min(
        (this.width - 2 * paddingX) / Math.max(maxX - minX, 1),
        (this.height - 2 * paddingY) / Math.max(maxY - minY, 1),
        1.5,
      )
      //node coordinates are relative to the centre of the svg
      const centreX = (minX + maxX) / 2 + this.width / 2
      const centreY = (minY + maxY) / 2 + this.height / 2
      const transform = zoomIdentity
        .translate(this.width / 2 - k * centreX, this.height / 2 - k * centreY)
        .scale(k)
      select(this.$refs.svg).call(this.zoomBehaviour.transform, transform)
    },
    //forget dragged positions and lay out the network again
    relayout() {
      this.nodes.forEach((n) => {
        n.fx = null
        n.fy = null
        n.sticky = false
      })
      this.userHasZoomed = false
      if (this.store.network) {
        this.store.network.simulated = false
      }
      initSimulation()
      restartSimulation(this.nodes, this.links)
    },
    linkState(link) {
      if (this.highlightedFrameIds == null) return 'normal'
      const ends = [link.source.frame.id, link.target.frame.id]
      if (ends.includes(this.selectedFrameId)) return 'highlighted'
      return ends.every((id) => this.highlightedFrameIds.includes(id)) ? 'normal' : 'dimmed'
    },
    handleMouseDown(e, node) {
      e.stopPropagation()
      this.draggedNode = node
      //halt simulation
      stopSimulation()
    },
    handleMouseMove(e) {
      if (this.draggedNode) {
        this.draggedDistance += Math.abs(e.movementX) + Math.abs(e.movementY)
        this.draggedNode.x += e.movementX / this.currentZoomLevel
        this.draggedNode.y += e.movementY / this.currentZoomLevel
        this.nodePositions = [...this.nodePositions]
      }
    },
    handleMouseUp() {
      if (!this.draggedNode) return
      if (this.draggedDistance < 3) {
        //no drag, but a click: select the node, or deselect it when it was selected already
        this.$emit('select', this.draggedNode.frame.id == this.selectedFrameId ? null : this.draggedNode)
      } else {
        //fix position
        this.draggedNode.fx = this.draggedNode.x
        this.draggedNode.fy = this.draggedNode.y
        this.draggedNode.sticky = true
      }
      this.draggedNode = null
      this.draggedDistance = 0
    },
    //to prevent arrow point overlapping with node
    adaptLinkLength(x1, y1, x2, y2) {
      const deltaX = x2 - x1
      const deltaY = y2 - y1
      const length = Math.sqrt(deltaX * deltaX + deltaY * deltaY)
      return [x2 - (this.arrowSize / length) * deltaX, y2 - (this.arrowSize / length) * deltaY]
    },
    getCurvedPath(x1, y1, x2, y2, adaptLength = false, curve = 0) {
      if (x1 == x2 && y1 == y2) {
        //self loop. shift y1 up, and y2 down
        y1 += 4
        y2 -= 4
      }
      if (adaptLength) {
        //if link is directed, shorten curve so there is room for arrow point
        ;[x2, y2] = this.adaptLinkLength(x1, y1, x2, y2)
      }
      const dx = x2 - x1
      const dy = y2 - y1
      const mx = (x1 + x2) / 2
      const my = (y1 + y2) / 2

      const len = Math.sqrt(dx * dx + dy * dy)

      const normX = -dy / len
      const normY = dx / len

      const cx = mx + normX * curve
      const cy = my + normY * curve

      return `M ${x1},${y1} Q ${cx},${cy} ${x2},${y2}`
    },
  },
  watch: {
    nodes() {
      //restart simulation; there is none yet when the network was restored from stored positions
      initSimulation()
      restartSimulation(this.nodes, this.links)
    },
  },
}
</script>

<style scoped>
.diagram {
  overflow: hidden;
}

.diagram > svg {
  display: block;
}
</style>
