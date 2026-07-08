<template>
  <div class="row items-center">
    <div class="q-ml-lg row items-center q-gutter-xs cursor-pointer nav-button"
      :class="{'selected': $route.name == view.routeName}"
      v-for="view in views"
      :key="view.id"
      @click="$router.push({ name: view.routeName })">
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
import LoadSaveInterpretationBanner from "./LoadSaveIntepretationBanner.vue"
import Changelog from "./Changelog.vue"
import { useRegelStore } from 'src/stores/regel';

export default {
  data: () => ({
    showChangelog: false,
    store: useRegelStore(),
    views: [
        {
          id: 0,
          label: "Set task",
          routeName: 'task',
          completed: false,
          icon: 'mdi-head-dots-horizontal-outline',
          nextView: 1,
          previousView: undefined
        },
        {
          id: 1,
          label: "Collect sources",
          routeName: 'sources',
          completed: false,
          icon: 'mdi-bookmark-box-multiple-outline',
          nextView: 2,
          previousView: 0
        },
        {
          id: 2,
          label: "Interpret sources",
          routeName: 'interpretation',
          completed: false,
          icon: 'mdi-thought-bubble-outline',
          nextView: 3,
          previousView: 1
        },
        {
          id: 3,
          label: "View interpretation",
          routeName: 'visualization',
          completed: false,
          icon: 'mdi-file-tree',
          nextView: 4,
          previousView: 2
        },
        {
          id: 4,
          label: "Make interpretations executable",
          routeName: 'executable',
          completed: false,
          icon: 'mdi-timeline-check-outline',
          nextView: 5,
          previousView: 3
        },
        {
          id: 5,
          label: "Execute task",
          routeName: 'execute',
          completed: false,
          icon: 'mdi-playlist-check',
          nextView: undefined,
          previousView: 4
        },
      ],
  }),
  components: {
    LoadSaveInterpretationBanner,
    Changelog
  },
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
