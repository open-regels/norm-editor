<!-- one act or claim-duty in the network: acts are circles, claim-duties squares -->
<template>
  <g class="node" :class="{ 'node--dimmed': dimmed, 'node--selected': selected }">
    <title>{{ title }}</title>
    <!-- larger invisible target, so small nodes are easy to click -->
    <circle :r="size + 10" fill="transparent" />
    <circle
      v-if="selected"
      :r="size + 6"
      fill="none"
      :stroke="selectionColor"
      stroke-width="3"
    />
    <circle v-if="isAct" :r="size" :fill="color" stroke="#ffffff" stroke-width="2" />
    <rect
      v-else
      :x="-size"
      :y="-size"
      :width="size * 2"
      :height="size * 2"
      rx="2"
      :fill="color"
      stroke="#ffffff"
      stroke-width="2"
    />
    <text class="node__label" :x="size + 8" dy="4" font-size="13">{{ label }}</text>
    <text v-if="missingRoles > 0" class="node__meta" :x="size + 8" dy="19" font-size="11">
      {{ missingRoles }} of {{ roles.length }} roles not set
    </text>
  </g>
</template>

<script>
import { hexColors } from '../helpers/config.js'
import { rolesOf } from '../helpers/frameRelations.js'

export default {
  props: {
    node: Object,
    selected: Boolean,
    dimmed: Boolean,
  },
  data: () => ({
    selectionColor: '#e17000',
  }),
  computed: {
    frame() {
      return this.node.frame
    },
    isAct() {
      return this.frame.typeId == 'act'
    },
    size() {
      return this.isAct ? 11 : 9
    },
    color() {
      return hexColors[this.frame.typeId]
    },
    roles() {
      return rolesOf(this.frame)
    },
    missingRoles() {
      return this.roles.filter((r) => !r.frame).length
    },
    label() {
      const name = this.frame.shortName || `Untitled ${this.isAct ? 'act' : 'claim-duty'}`
      return name.length > 40 ? `${name.slice(0, 40).trim()}…` : name
    },
    title() {
      return this.frame.shortName || this.label
    },
  },
}
</script>

<style scoped>
.node {
  cursor: pointer;
  transition: opacity 0.15s;
}

.node--dimmed {
  opacity: 0.25;
}

/* white halo keeps labels readable on top of links */
.node__label,
.node__meta {
  paint-order: stroke;
  stroke: #fafafa;
  stroke-width: 4px;
  stroke-linejoin: round;
  user-select: none;
}

.node__label {
  fill: rgba(0, 0, 0, 0.87);
}

.node--selected .node__label {
  font-weight: 700;
}

.node__meta {
  fill: #b35900;
}
</style>
