<template>
  <section class="iou-pane">
    <template v-if="frameBeingEdited">
      <!-- one tab per frame that is open in the editor -->
      <div class="editor-tabs" role="tablist">
        <div
          v-for="frame in framesOpenInEditor"
          :key="frame.id"
          role="tab"
          :aria-selected="frame.id == frameBeingEdited.id"
          class="editor-tab non-selectable"
          :class="{ 'editor-tab--active': frame.id == frameBeingEdited.id }"
          @click="frameChipClicked(frame)"
        >
          <span class="iou-swatch" :class="`bg-${getFrameColor(frame)}`" />
          <span class="ellipsis">{{ tabLabel(frame) }}</span>
          <q-btn
            flat
            round
            dense
            size="xs"
            icon="mdi-close"
            class="editor-tab__close"
            @click.stop="closeTab(frame)"
          >
            <q-tooltip class="iou-tip">Close (changes are kept)</q-tooltip>
          </q-btn>
          <q-tooltip v-if="frame.shortName" class="iou-tip" :delay="600">{{ frame.shortName }}</q-tooltip>
        </div>
      </div>
      <div class="iou-pane__body">
        <FactFrameForm v-if="frameBeingEdited.typeId == 'fact'" :key="frameBeingEdited.id" />
        <ActFrameForm v-else-if="frameBeingEdited.typeId == 'act'" :key="frameBeingEdited.id" />
        <ClaimdutyFrameForm
          v-else-if="frameBeingEdited.typeId == 'claim_duty'"
          :key="frameBeingEdited.id"
        />
      </div>
    </template>

    <template v-else>
      <div class="iou-pane__head">
        <q-icon name="mdi-pencil-box-outline" size="20px" color="primary" />
        <div class="iou-pane__title">Frame editor</div>
      </div>
      <div class="iou-pane__body">
        <div class="editor-empty">
          <div class="iou-section-head q-mb-md">How to interpret a source</div>
          <ol class="editor-steps">
            <li>
              <b>Select a passage</b> in the source text, for example the sentence that describes what
              someone may do.
            </li>
            <li>
              <b>Choose a frame type</b> in the menu that appears. An <b>act</b> is an action someone
              can perform; a <b>fact</b> is a thing, person or condition.
            </li>
            <li>
              <b>Fill in the roles</b> of the act. Click <b>Select</b> next to a role, then select the
              words in the source text or click an existing fact.
            </li>
          </ol>
          <div class="iou-lead q-mt-md">
            Open a frame by clicking it in the Frames list, or start from scratch with
            <b>New</b>.
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script>
import ActFrameForm from '../components/ActFrameForm.vue'
import FactFrameForm from '../components/FactFrameForm.vue'
import ClaimdutyFrameForm from '../components/ClaimdutyFrameForm.vue'
import { getFrameColor } from '../helpers/config.js'
import { frameTypes } from '../model/frame'
import { useRegelStore } from '../stores/regel.js'

export default {
  data: () => ({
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
    getFrameColor,
    tabLabel(frame) {
      return frame.shortName != '' ? frame.shortName : `Untitled ${frameTypes[frame.typeId].label.toLowerCase()}`
    },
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
    closeTab(frame) {
      const activeFrame = this.frameBeingEdited
      if ('activeField' in frame) {
        frame.activeField = null
      }
      if (frame.id == activeFrame.id) {
        this.store.booleanConstructBeingEdited = null
      }
      this.store.removeFrameFromEditList(frame)
      //closing a background tab should not switch away from the frame the user is looking at
      if (frame.id != activeFrame.id) {
        this.store.frameBeingEdited = activeFrame
      }
    },
  },
}
</script>

<style lang="css" scoped>
.editor-tabs {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  min-height: 52px;
  padding: 0 8px;
  border-bottom: 1px solid var(--iou-border);
  background: var(--iou-surface);
  overflow-x: auto;
}

.editor-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 1 auto;
  min-width: 90px;
  max-width: 220px;
  height: 38px;
  padding: 0 4px 0 10px;
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 4px 4px 0 0;
  font-size: 13px;
  color: var(--iou-text-light);
  cursor: pointer;
}

.editor-tab:hover {
  color: var(--iou-text);
  background: rgba(0, 0, 0, 0.03);
}

.editor-tab--active,
.editor-tab--active:hover {
  flex-shrink: 0;
  position: relative;
  top: 1px;
  background: #ffffff;
  border-color: var(--iou-border);
  box-shadow: inset 0 3px 0 var(--iou-accent);
  color: var(--iou-text);
  font-weight: 600;
}

.editor-tab__close {
  flex: none;
  color: var(--iou-text-light);
}

.editor-empty {
  max-width: 460px;
  margin: 40px auto;
  padding: 0 24px;
}

.editor-steps {
  margin: 0;
  padding-left: 20px;
  font-size: 14px;
  line-height: 1.6;
}

.editor-steps li + li {
  margin-top: 10px;
}

.editor-steps li::marker {
  font-weight: 700;
  color: var(--iou-accent);
}
</style>
