<template>
  <div class="frames-list">
    <div v-if="isFiltering && filteredFrames.length == 0" class="iou-empty">
      No frames with “{{ searchTerm }}” in their name.
    </div>
    <template v-else>
      <div class="group" v-for="(frameType, frameTypeId) in frameTypes" :key="frameTypeId">
        <div class="group__head">
          <span class="iou-swatch" :class="`bg-${colors[frameTypeId]}`" />
          <span class="group__label">{{ frameType.label }}</span>
          <span class="iou-count">{{ framesOfType(frameTypeId).length }}</span>
        </div>

        <div
          v-if="framesOfType(frameTypeId).length == 0 && !isFiltering"
          class="group__empty"
        >
          None yet
        </div>

        <!-- frames of this type; for facts: only the facts without a subtype -->
        <FrameChip
          v-for="frame in framesWithoutSubType(frameTypeId)"
          :key="frame.id"
          :frame="frame"
          block
          :selected="selectable ? frame.id == selectedFrameId : null"
          @frameclicked="onClick(frame)"
        />

        <template v-if="'subTypes' in frameType">
          <div
            v-for="(subType, subTypeId) in frameType.subTypes"
            :key="subTypeId"
            class="subgroup"
            :class="{ 'subgroup--empty': framesOfSubType(subTypeId).length == 0 }"
            v-show="!isFiltering || framesOfSubType(subTypeId).length > 0"
          >
            <div class="subgroup__head">
              <q-icon :name="icons[subTypeId]" size="16px" :color="colors[subTypeId]" />
              <span>{{ subType.label }}</span>
              <span class="iou-count">{{ framesOfSubType(subTypeId).length }}</span>
            </div>
            <FrameChip
              v-for="frame in framesOfSubType(subTypeId)"
              :key="frame.id"
              :frame="frame"
              block
              :selected="selectable ? frame.id == selectedFrameId : null"
              @frameclicked="onClick(frame)"
            />
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<script>
import FrameChip from '../components/FrameChip.vue'
import { frameTypes } from '../model/frame'
import { icons, colors } from '../helpers/config'
import { useRegelStore } from '../stores/regel.js'
export default {
  data: () => ({
    frameTypes: frameTypes,
    icons: icons,
    colors: colors,
    minimumLengthSearchTerm: 2,
    store: useRegelStore(),
  }),
  components: {
    FrameChip,
  },
  props: {
    searchTerm: String,
    //when true, clicking a frame emits 'select' instead of opening it in the editor
    selectable: Boolean,
    selectedFrameId: String,
  },
  emits: ['select'],
  computed: {
    frames() {
      return this.store.frames
    },
    isFiltering() {
      return this.searchTerm.length >= this.minimumLengthSearchTerm
    },
    filteredFrames() {
      return this.isFiltering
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
    framesOfType(frameTypeId) {
      return this.filteredFrames.filter((f) => f.typeId == frameTypeId)
    },
    framesWithoutSubType(frameTypeId) {
      return this.framesOfType(frameTypeId).filter(
        (f) => f.typeId != 'fact' || f.subTypeIds.length == 0,
      )
    },
    framesOfSubType(subTypeId) {
      return this.framesOfType('fact').filter((f) => f.subTypeIds.includes(subTypeId))
    },
    onClick(frame) {
      if (this.selectable) {
        this.$emit('select', frame)
      } else if (this.addingAnnotationToExistingFrame) {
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
.frames-list {
  padding: 4px 8px 16px;
}

.group {
  padding: 8px 0 4px;
}

.group + .group {
  border-top: 1px solid var(--iou-text-lightest);
}

.group__head,
.subgroup__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
}

.group__label {
  font-size: 13px;
  font-weight: 700;
}

.group__empty {
  padding: 0 8px 4px 26px;
  font-size: 13px;
  font-style: italic;
  color: var(--iou-text-light);
}

.subgroup {
  margin-left: 10px;
}

.subgroup__head {
  font-size: 13px;
  font-weight: 600;
  color: var(--iou-text-light);
}

.subgroup--empty .subgroup__head {
  opacity: 0.6;
  font-weight: 400;
}
</style>
