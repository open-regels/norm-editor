<template>
  <div class="row">
    <div v-if="framesOpenInEditor.length > 0" class="col-2 bg-grey-12 q-pa-md q-ma-sm">
      <div class="text-bold">Editing:</div>
      <div v-for="frame in framesOpenInEditor">
        <div class="edit-entry">
          <div :class="{ dot: frame == frameBeingEdited }" />
          <div
            class="text-white frame-label chip ellipsis"
            style="max-width: 200px"
            :class="`bg-${getFrameColor(frame)}`"
            @click="frameChipClicked(frame)"
          >
            {{
              frame.shortName != ''
                ? frame.shortName
                : frame.typeId == 'fact' && frame.subTypeId
                  ? frameTypes.fact.subTypes[frame.subTypeId].label
                  : frameTypes[frame.typeId].label
            }}
          </div>
        </div>
      </div>
    </div>
    <div class="col">
      <q-card flat bordered v-if="frameBeingEdited" class="my-card q-ma-sm">
        <template v-if="frameBeingEdited.typeId == 'fact'">
          <FactFrameForm />
        </template>
        <template v-else-if="frameBeingEdited.typeId == 'act'">
          <ActFrameForm />
        </template>
        <template v-else-if="frameBeingEdited.typeId == 'claim_duty'">
          <ClaimdutyFrameForm />
        </template>
      </q-card>
    </div>
  </div>
</template>

<script>
import ActFrameForm from '../components/ActFrameForm.vue'
import FactFrameForm from '../components/FactFrameForm.vue'
import ClaimdutyFrameForm from '../components/ClaimdutyFrameForm.vue'
import { icons, colors } from '../helpers/config.js'
import { frameTypes } from '../model/frame'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
    icons: icons,
    colors: colors,
    frameTypes: frameTypes,
    store: useRegelStore(),
  }),
  components: {
    ActFrameForm,
    FactFrameForm,
    ClaimdutyFrameForm,
  },
  computed: {
    frameBeingEdited() {
      return this.store.frameBeingEdited
    },
    framesOpenInEditor() {
      return this.store.framesOpenInEditor
    },
    addingAnnotationToExistingFrame() {
      return this.store.addingAnnotationToExistingFrame
    },
    booleanConstructBeingEdited() {
      return this.store.booleanConstructBeingEdited
    },
  },
  methods: {
    frameChipClicked(frame) {
      if (this.addingAnnotationToExistingFrame) {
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
        this.store.frameBeingEdited = frame
      }
    },
    getFrameColor(frame) {
      return frame.typeId != 'fact' || frame.subTypeIds.length == 0
        ? colors[frame.typeId]
        : frame.subTypeIds.length > 1
          ? colors.multiple
          : colors[frame.subTypeIds[0]]
    },
  },
}
</script>

<style lang="css" scoped>
.chip {
  user-select: none;
  cursor: pointer;
}

.frame-label {
  border-radius: 4px;
  padding: 4px 6px;
  font-size: 10pt;
  line-height: 1rem;
  margin: 2px;
}

.edit-entry {
  display: grid;
  grid-template-columns: 8px auto;
  column-gap: 2px;
}

.dot {
  margin-top: 10px;
  width: 8px;
  height: 8px;
  border-radius: 4px;
  background-color: #666666;
}
</style>
