<script>
import { icons } from '../helpers/config.js'
import { useRegelStore } from '../stores/regel.js'

export default {
  name: 'LoadSaveInterpretationBanner',
  data: () => ({
    icons: icons,
    store: useRegelStore(),
  }),
  methods: {
    saveInterpretationAsJson() {
      this.store.saveInterpretationAsJson()
    },
    saveInterpretationAsTrig() {
      this.store.saveInterpretationAsTrig()
    },
    saveInterpretationRemotely() {
      this.store.saveInterpretationTriply()
    },
    chooseFile(fileType) {
      switch (fileType) {
        case 'json':
          this.$refs.fileUpload.click()
          break
        case 'rdf':
          this.$refs.fileUploadRDF.click()
          break
      }
    },
    handleFileSelection(evt) {
      const reader = new FileReader()
      reader.onload = (evt) => {
        this.store.loadInterpretation(evt.target.result)
        this.$router.push({ name: 'interpretation' })
      }
      reader.readAsText(evt.target.files[0])
    },
    handleFileSelectionRDF(evt) {
      const reader = new FileReader()
      reader.onload = async (evt) => {
        await this.store.loadInterpretationFromRDF(evt.target.result)
        this.$router.push({ name: 'interpretation' })
      }
      reader.readAsText(evt.target.files[0])
    },
    loadRemoteInterpretation() {
      this.store.setTaskOverview(true)
    },
  },
}
</script>

<template>
  <div class="row no-wrap items-center save-load-button-container">
    <q-btn round size="sm" icon="mdi-file-upload-outline" color="white" text-color="primary">
      <q-menu fit transition-show="jump-down" transition-hide="jump-up">
        <q-list>
          <q-item class="label" disable>
            <q-item-label>Locally</q-item-label>
          </q-item>
          <q-separator></q-separator>
          <q-item clickable v-close-popup dense @click="chooseFile('json')">
            <q-item-section>JSON</q-item-section>
          </q-item>
          <q-item clickable v-close-popup dense @click="chooseFile('rdf')">
            <q-item-section>RDF</q-item-section>
          </q-item>
          <q-separator></q-separator>
          <q-item class="label" disable>
            <q-item-label>Remotely</q-item-label>
          </q-item>
          <q-separator></q-separator>
          <q-item clickable v-close-popup dense @click="loadRemoteInterpretation">
            <q-item-section>Triply</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
      <q-tooltip class="iou-tip">
        <div>Load an interpretation</div>
      </q-tooltip>
    </q-btn>
    <q-btn round size="sm" icon="mdi-content-save" color="white" text-color="primary">
      <q-menu fit transition-show="jump-down" transition-hide="jump-up">
        <q-list>
          <q-item class="label" disable>
            <q-item-label>Locally</q-item-label>
          </q-item>
          <q-separator></q-separator>
          <q-item clickable v-close-popup dense @click="saveInterpretationAsJson">
            <q-item-section>JSON</q-item-section>
          </q-item>
          <q-item clickable v-close-popup dense @click="saveInterpretationAsTrig">
            <q-item-section>RDF</q-item-section>
          </q-item>
          <q-separator></q-separator>
          <q-item class="label" disable>
            <q-item-label>Remotely</q-item-label>
          </q-item>
          <q-separator></q-separator>
          <q-item clickable v-close-popup dense @click="saveInterpretationRemotely">
            <q-item-section>Triply</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
      <q-tooltip class="iou-tip">
        <div>Save the current interpretation</div>
      </q-tooltip>
    </q-btn>

    <input type="file" @change="handleFileSelection" hidden ref="fileUpload" />
    <input
      type="file"
      @change="handleFileSelectionRDF"
      accept=".trig,application/trig"
      hidden
      ref="fileUploadRDF"
    />
  </div>
</template>

<style scoped lang="css">
.label {
  min-height: 20px;
}

.save-load-button-container {
  /* translucent group on the navy header, like the search box on the documentation site */
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 4px;
  gap: 6px;
  padding: 3px 6px;
}
</style>
