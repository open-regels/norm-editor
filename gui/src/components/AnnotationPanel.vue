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
    <q-card bordered>
      <q-card-section>
        <div>
          <span v-for="snippet in snippetsForThisAnnotation" :key="snippet.id">
            {{ snippet.text }}
          </span>
        </div>
      </q-card-section>
      <q-card-section>
        <div class="label">Create new frame</div>

        <div>
          <q-btn
            v-for="(frameType, frameTypeId) in frameTypes"
            :key="frameTypeId"
            class="q-mr-sm"
            :label="frameType.label"
            :color="colors[frameTypeId]"
            @click="frameTypeButtonClicked(frameTypeId)"
          />
        </div>
      </q-card-section>
      <q-card-actions>
        <div class="label">Or</div>
        <q-btn flat @click="addingToExistingFrame" color="primary" :disabled="frames.length == 0">
          Add to existing frame
        </q-btn>
      </q-card-actions>
      <q-card-actions>
        <q-btn color="negative" flat @click="cancelAnnotation">Cancel</q-btn>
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
  width: 440px;
}

.message {
  font-weight: bold;
}

.label {
  margin-right: 10px;
}

.label.bold {
  font-weight: bold;
}
</style>
