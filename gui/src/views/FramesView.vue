<template>
  <section class="iou-pane iou-pane--accent">
    <div class="iou-pane__head">
      <q-icon name="mdi-shape-outline" size="20px" color="accent" />
      <div class="iou-pane__title">Frames</div>
      <span class="iou-count">{{ frames.length }}</span>
      <q-space />
      <q-btn-toggle
        :model-value="view"
        @update:model-value="$emit('update:view', $event)"
        dense
        unelevated
        size="sm"
        toggle-color="primary"
        color="grey-2"
        text-color="grey-8"
        :options="[
          { value: 'list', slot: 'list' },
          { value: 'network', slot: 'network' },
        ]"
      >
        <template #list>
          <q-icon name="mdi-format-list-bulleted" size="18px" />
          <q-tooltip class="iou-tip">Show as list</q-tooltip>
        </template>
        <template #network>
          <q-icon name="mdi-graph-outline" size="18px" />
          <q-tooltip class="iou-tip">Show as network</q-tooltip>
        </template>
      </q-btn-toggle>
      <NewFrameMenu />
    </div>

    <template v-if="view == 'list'">
      <div class="iou-pane__toolbar">
        <q-input v-model="searchTerm" dense outlined clearable placeholder="Filter on name" @clear="searchTerm = ''">
          <template v-slot:prepend>
            <q-icon name="mdi-magnify" size="18px" />
          </template>
        </q-input>
      </div>
      <div class="iou-pane__body">
        <FramesList :searchTerm="searchTerm ?? ''" />
      </div>
    </template>
    <div v-else class="iou-pane__body frames-network">
      <Network />
    </div>
  </section>
</template>

<script>
import NewFrameMenu from '../components/NewFrameMenu.vue'
import FramesList from '../components/FramesList.vue'
import Network from '../components/Network.vue'
import { useRegelStore } from 'src/stores/regel'

export default {
  props: {
    view: { type: String, default: 'list' }, //either 'list' or 'network'
  },
  emits: ['update:view'],
  data: () => ({
    searchTerm: '',
    store: useRegelStore(),
  }),
  computed: {
    frames() {
      return this.store.$state.frames
    },
  },
  components: {
    FramesList,
    Network,
    NewFrameMenu,
  },
}
</script>

<style lang="css" scoped>
.frames-network {
  display: flex;
  flex-direction: column;
  padding: 8px 12px;
  font-size: 13px;
  overflow: hidden;
}

/* the graph takes the remaining height below the network filter */
.frames-network :deep(.height-fill-available) {
  flex: 1 1 auto;
  min-height: 0;
  margin-top: 8px;
  overflow: hidden;
}
</style>
