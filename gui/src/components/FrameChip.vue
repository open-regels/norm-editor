<template>
  <!-- full-width row, used in the frames list -->
  <div
    v-if="block"
    class="frame-row non-selectable"
    :class="{
      'frame-row--active': isActive,
      'frame-row--pickable': isPickable,
      'no-pointer-events frame-row--disabled': disabled,
    }"
    @click="$emit('frameclicked')"
  >
    <span class="iou-swatch" :class="`bg-${frameColor}`" />
    <span class="ellipsis" :class="{ 'frame-row__untitled': !hasName }">{{ label }}</span>
    <q-icon v-if="isOpen" name="mdi-pencil-outline" size="14px" class="frame-row__open" />
    <q-tooltip v-if="hasName" class="iou-tip" :delay="600" anchor="center right" self="center left">
      <div style="max-width: 300px">{{ frame.shortName }}</div>
    </q-tooltip>
  </div>

  <!-- compact coloured chip, used in roles and conditions -->
  <div v-else>
    <div
      class="text-white frame-label ellipsis non-selectable"
      style="max-width: 400px"
      :class="
        disabled
          ? 'bg-grey no-pointer-events cursor-not-allowed'
          : `bg-${frameColor} cursor-pointer`
      "
      @click="$emit('frameclicked')"
    >
      {{ frame.shortName?.length > 0 ? frame.shortName : frame.typeId }}
    </div>
    <q-tooltip class="iou-tip">
      <div style="max-width: 300px">
        {{ frame.shortName != '' ? frame.shortName : '- no label given yet -' }}
      </div>
    </q-tooltip>
  </div>
</template>

<script>
import { getFrameColor } from '../helpers/config.js'
import { frameTypes } from '../model/frame'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
    store: useRegelStore(),
  }),
  props: {
    frame: Object,
    block: Boolean, //render as a full-width list row instead of a chip
    //when given, the row is highlighted by this flag instead of by the frame being edited,
    //and the editing states (disabled, pickable) are ignored. used outside the editor.
    selected: { type: Boolean, default: null },
  },
  emits: ['frameclicked'],
  computed: {
    frameBeingEdited() {
      return this.store.frameBeingEdited
    },
    booleanConstructBeingEdited() {
      return this.store.booleanConstructBeingEdited
    },
    frameColor() {
      return getFrameColor(this.frame)
    },
    hasName() {
      return this.frame.shortName?.length > 0
    },
    label() {
      return this.hasName ? this.frame.shortName : `Untitled ${frameTypes[this.frame.typeId].label.toLowerCase()}`
    },
    isActive() {
      return this.selected ?? this.frameBeingEdited?.id == this.frame.id
    },
    isOpen() {
      return this.selected === null && this.store.framesOpenInEditor.some((f) => f.id == this.frame.id)
    },
    //true while the user is choosing a frame for a role, a condition or an annotation
    isPickable() {
      return (
        this.selected === null &&
        !this.disabled &&
        (this.store.addingAnnotationToExistingFrame ||
          this.booleanConstructBeingEdited != null ||
          this.frameBeingEdited?.activeField != null)
      )
    },
    //prevent non-fact frames from being selected as a role of an Act or ClaimDuty
    //or as part of a boolean construct
    //prevent a frame from being part of itselfs
    disabled() {
      return (
        this.selected === null &&
        this.frameBeingEdited != null &&
        ((['act', 'claim_duty'].includes(this.frameBeingEdited.typeId) &&
          this.frameBeingEdited.activeField != null) ||
          this.booleanConstructBeingEdited != null) &&
        (this.frame.typeId != 'fact' || this.frame.id == this.frameBeingEdited.id)
      )
    },
  },
}
</script>

<style lang="css" scoped>
.frame-label {
  border-radius: 4px;
  padding: 4px 6px;
  font-size: 10pt;
  line-height: 1rem;
  margin: 2px;
}

.frame-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 4px 8px;
  border-radius: 4px;
  border-left: 3px solid transparent;
  font-size: 13.5px;
  line-height: 1.3;
  cursor: pointer;
}

.frame-row:hover {
  background: var(--iou-surface);
}

.frame-row--active,
.frame-row--active:hover {
  background: #e6edf5;
  border-left-color: var(--iou-primary);
  font-weight: 600;
}

.frame-row--pickable:hover {
  background: #fdf0e3;
  border-left-color: var(--iou-accent);
}

.frame-row--disabled {
  opacity: 0.4;
}

.frame-row__untitled {
  font-style: italic;
  color: var(--iou-text-light);
}

.frame-row__open {
  margin-left: auto;
  color: var(--iou-text-light);
}
</style>
