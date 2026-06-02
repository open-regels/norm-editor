<template>
  <div>
    <div class="fact-container" v-for="(frameType, frameTypeId) in frameTypes">
      <b>{{ frameType.label }}</b>
      <div class="chips">
        <div
          v-for="frame in filteredFrames.filter(
            (f) => f.typeId == frameTypeId && (f.typeId != 'fact' || f.subTypeIds.length == 0),
          )"
        >
          <FrameChip :frame="frame" @frameclicked="onClick(frame)" />
        </div>
      </div>
      <div v-if="'subTypes' in frameType">
        <div v-for="(subType, subTypeId) in frameType.subTypes" class="q-ml-sm">
          <q-avatar size="md" :icon="icons[subTypeId]" />
          <b>{{ subType.label }}</b>
          <div class="chips">
            <div
              v-for="frame in filteredFrames.filter(
                (f) => f.typeId == frameTypeId && f.subTypeIds.includes(subTypeId),
              )"
            >
              <FrameChip :frame="frame" @frameclicked="onClick(frame)" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import FrameChip from '../components/FrameChip.vue'
import { frameTypes } from '../model/frame'
import { icons } from '../helpers/config'
import { useRegelStore } from '../stores/regel.js'
export default {
  data: () => ({
    frameTypes: frameTypes,
    icons: icons,
    minimumLengthSearchTerm: 2,
    store: useRegelStore(),
  }),
  components: {
    FrameChip,
  },
  props: {
    searchTerm: String,
  },
  computed: {
    frames() {
      return this.store.frames
    },
    filteredFrames() {
      return this.searchTerm.length >= this.minimumLengthSearchTerm
        ? this.frames.filter((f) =>
            f.shortName.toLowerCase().includes(this.searchTerm.toLowerCase()),
          )
        : this.frames
    },
    frameBeingEdited() {
      return this.store.frameBeingEdited
    },
    annotationToBeAddedToExistingFrame() {
      return this.store.annotationToBeAddedToExistingFrame
    },
    addingAnnotationToExistingFrame() {
      return this.store.addingAnnotationToExistingFrame
    },
    framesOpenInEditor() {
      return this.store.framesOpenInEditor
    },
    booleanConstructBeingEdited() {
      return this.store.booleanConstructBeingEdited
    },
  },
  methods: {
    onClick(frame) {
      if (this.addingAnnotationToExistingFrame) {
        //add annotation to this frame
        this.store.annotationToBeAddedToExistingFrame.frame = frame
        this.store.addingAnnotationToExistingFrame = false
        this.store.annotationToBeAddedToExistingFrame = null
      } else if (
        this.frameBeingEdited &&
        'activeField' in this.frameBeingEdited &&
        this.frameBeingEdited.activeField
      ) {
        //add frame to field in frame being edited

        this.frameBeingEdited.addFrame(frame)
        this.frameBeingEdited.activeField = null
      } else if (this.booleanConstructBeingEdited) {
        this.booleanConstructBeingEdited.frame = frame
        this.store.booleanConstructBeingEdited = null
      } else {
        //open this frame in edit panel
        this.store.frameBeingEdited = frame
        //if the frame is not yet in the list of edited frames, add it
        if (!this.framesOpenInEditor.some((f) => f.id == frame.id)) {
          this.store.framesOpenInEditor = [...this.store.framesOpenInEditor, frame]
        }
      }
    },
  },
}
</script>

<style lang="css" scoped>
.class-label {
  text-transform: uppercase;
}

.fact-container {
  margin: 10px 0px;
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  justify-content: flex-start;
}

.chips {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
}
</style>
