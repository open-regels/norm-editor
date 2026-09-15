<template>
  <div
    id="annotationPanel"
    ref="annotationPanel"
    v-if="annotation"
    :style="{
      left: coordX + 50 + 'px',
      top: coordY - 100 + 'px',
    }"
  >
    <q-card class="annotation-card">
      <q-card-section class="q-pb-sm">
        <div class="iou-group-label q-mb-xs">Selected text</div>
        <blockquote class="selected-text">
          <span v-for="snippet in snippetsForThisAnnotation" :key="snippet.id">{{ snippet.text }}</span>
        </blockquote>
      </q-card-section>
      <q-card-section class="q-pt-none">
        <div class="iou-group-label q-mb-sm">Create a new frame</div>
        <div class="row q-gutter-sm">
          <q-btn
            v-for="(frameType, frameTypeId) in frameTypes"
            :key="frameTypeId"
            unelevated
            no-caps
            :label="frameType.label"
            :color="colors[frameTypeId]"
            @click="frameTypeButtonClicked(frameTypeId)"
          />
        </div>
      </q-card-section>
      <q-separator />
      <q-card-actions>
        <q-btn
          flat
          no-caps
          color="primary"
          icon="mdi-link-variant-plus"
          label="Add to existing frame"
          :disable="frames.length == 0"
          @click="addingToExistingFrame"
        />
        <q-space />
        <q-btn flat no-caps color="grey-8" label="Cancel" @click="cancelAnnotation" />
      </q-card-actions>
    </q-card>
  </div>
</template>

<script>
import { colors } from '../helpers/config.js'
import { frameTypes } from '../model/frame'
import { useRegelStore } from '../stores/regel.js'
export default {
  data: () => ({
    colors: colors,
    coordX: 0,
    coordY: 0,
    frameTypes: frameTypes,
    store: useRegelStore(),
  }),
  computed: {
    annotation() {
      return this.store.annotationBeingEdited
    },
    frames() {
      return this.store.frames
    },
    clickedPosition() {
      return this.store.clickedPosition
    },
    snippetsForThisAnnotation() {
      return this.store.sourceDocuments
        .map((sourceDoc) => sourceDoc.getSnippetsForAnnotation(this.annotation))
        .flat()
    },
  },
  // update component lifecycle hook
  updated() {
    if (this.annotation) {
      this.coordY = this.determineCoordY(this.$refs.annotationPanel.clientHeight)
      this.coordX = this.determineCoordX()
    }
  },
  methods: {
    frameTypeButtonClicked(frameTypeId) {
      //create new frame, set annotation's frame to this new frame
      this.store.addNewFrame({
        frameTypeId: frameTypeId,
        subTypeId: null,
        annotation: this.annotation,
        openInEditor: true,
        initialLabel: this.snippetsForThisAnnotation.map((s) => s.text).join(''),
      })
      this.store.$state.annotationBeingEdited = null
    },
    cancelAnnotation() {
      this.store.deleteAnnotation(this.annotation) // == annotationBeingEdited
      this.store.annotationBeingEdited = null
    },
    addingToExistingFrame() {
      this.store.annotationToBeAddedToExistingFrame = this.annotation
      this.store.addingAnnotationToExistingFrame = true
      this.store.annotationBeingEdited = null
    },
    determineCoordX() {
      return window.innerWidth - this.clickedPosition[0] > 440
        ? this.clickedPosition[0]
        : this.clickedPosition[0] - 440
    },
    determineCoordY(componentsHeight) {
      if (window.innerHeight - this.clickedPosition[1] < componentsHeight) {
        return this.clickedPosition[1] - componentsHeight
      } else {
        return this.clickedPosition[1]
      }
    },
  },
}
</script>

<style lang="css" scoped>
#annotationPanel {
  position: absolute;
  z-index: 10;
  width: 440px;
}

.annotation-card {
  border-top: 4px solid var(--iou-accent);
  box-shadow: var(--iou-shadow-z2), 0 8px 24px rgba(0, 0, 0, 0.12);
}

.selected-text {
  margin: 0;
  padding: 6px 10px;
  border-left: 3px solid var(--iou-border);
  background: var(--iou-surface);
  font-size: 13.5px;
  line-height: 1.5;
  max-height: 120px;
  overflow-y: auto;
}
</style>
