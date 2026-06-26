<template>
  <div class="row items-center">
    <div class="q-ml-lg row items-center q-gutter-xs cursor-pointer nav-button text-primary"
      :class="{'selected': activeView?.id == view.id}"
      v-for="view in views"
      :key="view.id"
      @click="this.updateActiveView(view)">
       <q-icon :name="view.icon" size="sm"/>
         <div>
          {{ view.label }}
         </div>
    </div>
    <div class="q-ml-lg col">
      <div class="float-right row items-center no-wrap">
        <q-btn
          flat
          round
          dense
          icon="mdi-history"
          color="primary"
          class="q-mr-sm"
          @click="showChangelog = true"
        >
          <q-tooltip>What's new</q-tooltip>
        </q-btn>
        <LoadSaveInterpretationBanner />
      </div>
    </div>
  </div>

  <!-- Changelog dialog, opened from the "What's new" button -->
  <q-dialog v-model="showChangelog">
    <q-card style="width: 720px; max-width: 92vw">
      <q-card-section class="row items-center q-pb-none">
        <q-space />
        <q-btn icon="mdi-close" flat round dense v-close-popup />
      </q-card-section>
      <q-card-section class="q-pt-none scroll" style="max-height: 80vh">
        <Changelog />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import TaskDefinitionView from "../views/TaskDefinitionView.vue";
import SourceCollectionView from "../views/SourceCollectionView.vue";
import InterpretationView from "../views/InterpretationView.vue";
import VisualizationView from "../views/visualization/VisualizationView.vue";
import LoadSaveInterpretationBanner from "./LoadSaveIntepretationBanner.vue"
import Changelog from "./Changelog.vue"
import { markRaw } from 'vue' //to prevent components from becoming reactive

export default {
    data: () => ({
    showChangelog: false,
    views: [
      {
        id: 0,
        label: "Set task",
        component: markRaw(TaskDefinitionView),
        completed: false,
        icon: 'mdi-head-dots-horizontal-outline'
      },
      {
        id: 1,
        label: "Collect sources",
        component: markRaw(SourceCollectionView),
        completed: false,
        icon: 'mdi-bookmark-box-multiple-outline'
      },
      {
        id: 2,
        label: "Interpret sources",
        component: markRaw(InterpretationView),
        completed: false,
        icon: 'mdi-thought-bubble-outline'
      },
      {
        id: 3,
        label: "View interpretation",
        component: markRaw(VisualizationView),
        completed: false,
        icon: 'mdi-file-tree'
      },
      {
        id: 4,
        label: "Make interpretations executable",
        component: null,
        completed: false,
        icon: 'mdi-timeline-check-outline'
      },
      {
        id: 5,
        label: "Execute task",
        component: null,
        completed: false,
        icon: 'mdi-playlist-check'
      },
    ],
  }),
  props: {
    activeView: Object
  },
  emits: ["changed"],
  components: {
    LoadSaveInterpretationBanner,
    Changelog
  },
  mounted() {
    this.updateActiveView(this.views[0])
  },
  methods: {
    updateActiveView(newView) {
      this.$emit('changed', newView);
    }
  }

}
</script>

<style>
.nav-button {
  border-bottom: 2px solid #ffffff00;
  padding: 8px 2px;
}
.nav-button:hover {
  border-bottom: 2px solid #b6d1ec;
}
.nav-button.selected {
  border-bottom: 2px solid #b6d1ec;
}
</style>
