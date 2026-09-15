<template>
  <section class="iou-pane">
    <div class="iou-pane__head">
      <q-icon name="mdi-shape-outline" size="20px" color="accent" />
      <div class="iou-pane__title">Frames</div>
      <span class="iou-count">{{ store.frames.length }}</span>
    </div>
    <div class="iou-pane__toolbar">
      <q-input v-model="searchTerm" dense outlined clearable placeholder="Filter on name" @clear="searchTerm = ''">
        <template v-slot:prepend>
          <q-icon name="mdi-magnify" size="18px" />
        </template>
      </q-input>
    </div>
    <div class="iou-pane__body">
      <FramesList
        :searchTerm="searchTerm ?? ''"
        selectable
        :selectedFrameId="selectedFrameId"
        @select="$emit('select', $event)"
      />
    </div>
  </section>
</template>

<script>
import FramesList from '../../components/FramesList.vue'
import { useRegelStore } from '../../stores/regel.js'

export default {
  props: {
    selectedFrameId: String,
  },
  emits: ['select'],
  data: () => ({
    searchTerm: '',
    store: useRegelStore(),
  }),
  components: {
    FramesList,
  },
}
</script>
