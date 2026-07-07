<template>
  <div class="row items-center">
    <div class="q-ml-lg row items-center q-gutter-xs cursor-pointer nav-button"
      :class="{'selected': $route.name == view.routeName}"
      v-for="view in store.views"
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
