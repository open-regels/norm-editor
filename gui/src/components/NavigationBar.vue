<template>
  <!-- top bar: app title and actions -->
  <div class="iou-header__bar">
    <q-icon name="mdi-scale-balance" size="24px" />
    <div class="iou-header__title">Norm Editor</div>
    <q-space />
    <BuildLine />
    <q-btn flat round dense icon="mdi-history" color="white" @click="showChangelog = true">
      <q-tooltip>What's new</q-tooltip>
    </q-btn>
    <a
      class="repo-link"
      :href="repoUrl"
      target="_blank"
      rel="noopener noreferrer"
    >
      <q-icon name="mdi-github" size="20px" />
      <span>GitHub</span>
    </a>
    <LoadSaveInterpretationBanner />
  </div>

  <!-- tabs bar: one tab per step -->
  <nav class="iou-tabs">
    <div
      v-for="view in views"
      :key="view.id"
      class="iou-tab"
      :class="{ selected: $route.name == view.routeName }"
      @click="$router.push({ name: view.routeName })"
    >
      <q-icon :name="view.icon" size="16px" />
      <span>{{ view.label }}</span>
    </div>
  </nav>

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
import BuildLine from "./BuildLine.vue"
import Changelog from "./Changelog.vue"
import { useRegelStore } from 'src/stores/regel';
import { REPO_URL } from 'src/helpers/repository';

export default {
  data: () => ({
    repoUrl: REPO_URL,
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
    BuildLine,
    Changelog
  },
}
</script>

<style scoped>
/* GitHub link in the top bar, orange like on the documentation site */
.repo-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  color: var(--iou-accent);
}
.repo-link:hover {
  color: var(--iou-accent-light);
}
</style>
