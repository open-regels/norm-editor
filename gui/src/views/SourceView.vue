<template>
  <section class="iou-pane">
    <div class="iou-pane__head">
      <q-icon name="mdi-book-open-page-variant-outline" size="20px" color="primary" />
      <div class="column no-wrap" style="min-width: 0">
        <div class="iou-pane__title">Source text</div>
        <div v-if="sourceDocuments.length == 1" class="iou-pane__subtitle">
          {{ sourceDocuments[0].title }}
        </div>
      </div>
      <q-space />
      <q-btn
        flat
        round
        dense
        color="grey-7"
        icon="mdi-chevron-double-left"
        @click="store.sourceViewIsCollapsed = true"
      >
        <q-tooltip class="iou-tip">Hide source text</q-tooltip>
      </q-btn>
    </div>

    <!-- one tab per source document -->
    <q-tabs
      v-if="sourceDocuments.length > 1"
      :model-value="displayedSourceDocument?.id"
      dense
      no-caps
      inline-label
      outside-arrows
      mobile-arrows
      align="left"
      active-color="primary"
      indicator-color="accent"
      class="source-tabs"
    >
      <q-tab
        v-for="doc in sourceDocuments"
        :key="doc.id"
        :name="doc.id"
        :label="doc.title"
        @click="setDisplayedSourceDocument(doc)"
      />
    </q-tabs>

    <div class="iou-pane__body">
      <div v-if="selectedSentences.length > 0" class="q-px-md q-py-md">
        <SentenceList :sentences="selectedSentences" :showNLP="true" />
      </div>
      <div v-else class="iou-empty">
        <q-icon name="mdi-text-box-search-outline" size="48px" />
        <p class="q-mt-md">
          There are no sentences to interpret yet. Load a source and select its sentences first.
        </p>
        <q-btn
          outline
          color="primary"
          icon="mdi-bookmark-box-multiple-outline"
          label="Collect sources"
          @click="$router.push({ name: 'sources' })"
        />
      </div>
    </div>
  </section>
</template>

<script>
import SentenceList from '../components/SentenceList.vue'
import { useRegelStore } from '../stores/regel.js'
export default {
  data: () => ({
    store: useRegelStore(),
  }),
  components: {
    SentenceList,
  },
  mounted() {
    //show by default the first document in the list of source documents
    this.store.$state.displayedSourceDocument =
      this.sourceDocuments.length > 0 ? this.sourceDocuments[0] : null
  },
  computed: {
    sourceDocuments() {
      return this.store.$state.sourceDocuments
    },
    displayedSourceDocument() {
      return this.store.$state.displayedSourceDocument
    },
    selectedSentences() {
      return this.displayedSourceDocument
        ? this.displayedSourceDocument.sentences.filter((s) => s.selected)
        : []
    },
  },
  methods: {
    setDisplayedSourceDocument(document) {
      this.store.$state.displayedSourceDocument = document
    },
  },
  watch: {
    sourceDocuments() {
      this.store.$state.displayedSourceDocument =
        this.sourceDocuments.length > 0 ? this.sourceDocuments[0] : null
    },
  },
}
</script>

<style lang="css" scoped>
.source-tabs {
  border-bottom: 1px solid var(--iou-border);
  color: var(--iou-text-light);
}
</style>
