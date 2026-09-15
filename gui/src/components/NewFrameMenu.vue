<template>
  <q-btn-dropdown unelevated no-caps dense color="accent" icon="mdi-plus" label="New" class="q-pl-xs q-pr-none">
    <q-list dense style="min-width: 160px">
      <q-item-label header class="q-py-sm">Add an empty frame</q-item-label>
      <q-item
        v-for="(frameType, frameTypeId) in frameTypes"
        :key="frameTypeId"
        clickable
        v-close-popup
        @click="createFrame(frameTypeId)"
      >
        <q-item-section side>
          <span class="iou-swatch" :class="`bg-${colors[frameTypeId]}`" />
        </q-item-section>
        <q-item-section>{{ frameType.label }}</q-item-section>
      </q-item>
    </q-list>
  </q-btn-dropdown>
</template>

<script>
import { colors } from '../helpers/config.js'
import { frameTypes } from '../model/frame.js'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
    colors: colors,
    frameTypes: frameTypes,
    store: useRegelStore(),
  }),
  methods: {
    createFrame(frameTypeId) {
      //add frame with empty annotation
      this.store.addNewFrame({
        frameTypeId: frameTypeId,
        annotation: null,
        subTypeId: null,
        openInEditor: true,
      })
    },
  },
}
</script>
