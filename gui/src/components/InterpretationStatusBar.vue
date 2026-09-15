<!-- one-line explanation of what the user can do next in the interpretation view.
     turns orange while the user is choosing a frame for a role or a precondition -->
<template>
  <div class="status-bar" :class="{ 'status-bar--active': status.active }" role="status">
    <q-icon :name="status.icon" size="20px" class="status-bar__icon" />
    <div class="status-bar__text">
      <span v-for="(part, index) in status.parts" :key="index" :class="{ 'text-weight-bold': part.bold }">{{
        part.text
      }}</span>
    </div>
    <q-btn
      v-if="status.cancel"
      flat
      dense
      no-caps
      class="status-bar__cancel"
      label="Cancel"
      icon="mdi-close"
      @click="status.cancel"
    />
  </div>
</template>

<script>
import { frameTypes } from '../model/frame.js'
import { useRegelStore } from '../stores/regel.js'

const roleLabels = {
  action: 'Action',
  actor: 'Actor',
  object: 'Object',
  recipient: 'Recipient',
  creates: 'Creates',
  terminates: 'Terminates',
  duty: 'Duty',
  claimant: 'Claimant',
  holder: 'Duty holder',
}

const text = (text) => ({ text })
const bold = (text) => ({ text, bold: true })
const shorten = (text, length = 40) => (text.length > length ? `${text.slice(0, length).trim()}…` : text)

export default {
  data: () => ({
    store: useRegelStore(),
  }),
  computed: {
    frameBeingEdited() {
      return this.store.frameBeingEdited
    },
    hasSentences() {
      return this.store.sourceDocuments.some((doc) => doc.sentences.some((s) => s.selected))
    },
    status() {
      const store = this.store
      const frame = this.frameBeingEdited

      if (store.addingAnnotationToExistingFrame) {
        return {
          active: true,
          icon: 'mdi-link-variant-plus',
          parts: [text('Click a frame in the '), bold('Frames'), text(' list to attach the selected text to it.')],
          cancel: () => {
            store.addingAnnotationToExistingFrame = false
            store.annotationToBeAddedToExistingFrame = null
          },
        }
      }

      if (frame && frame.activeField) {
        const subTypes = (frame.allowedSubTypesForActiveField || []).map(
          (id) => frameTypes.fact.subTypes[id].label,
        )
        const factDescription = subTypes.length > 0 ? `${subTypes.join(' or ')} fact` : 'fact'
        return {
          active: true,
          icon: 'mdi-cursor-text',
          parts: [
            text('Choosing the '),
            bold(roleLabels[frame.activeField] ?? frame.activeField),
            text(` of ${frameTypes[frame.typeId].label.toLowerCase()} `),
            bold(frame.shortName ? `“${shorten(frame.shortName)}”` : 'without a name'),
            text(`: select text in the source to create a new ${factDescription}, or click an existing one in the Frames list.`),
          ],
          cancel: () => {
            frame.activeField = null
          },
        }
      }

      if (store.booleanConstructBeingEdited) {
        return {
          active: true,
          icon: 'mdi-cursor-text',
          parts: [
            text('Choosing a '),
            bold('condition'),
            text(': select text in the source to create a new fact, or click an existing fact in the Frames list.'),
          ],
          cancel: () => {
            store.booleanConstructBeingEdited.beingEdited = false
            store.booleanConstructBeingEdited = null
          },
        }
      }

      if (store.annotationBeingEdited) {
        return {
          active: true,
          icon: 'mdi-shape-plus-outline',
          parts: [text('Choose a frame type for the selected text, or add it to an existing frame.')],
        }
      }

      if (!this.hasSentences) {
        return {
          icon: 'mdi-information-outline',
          parts: [text('No source text yet. Select sentences in step 2, '), bold('Collect sources'), text('.')],
        }
      }

      if (frame && frame.typeId != 'fact') {
        return {
          icon: 'mdi-information-outline',
          parts: [
            text(`Fill in the ${frameTypes[frame.typeId].label.toLowerCase()} on the right. Click `),
            bold('Select'),
            text(' next to a role, then select text in the source or click a fact.'),
          ],
        }
      }

      if (frame) {
        return {
          icon: 'mdi-information-outline',
          parts: [
            text('Choose the subtypes of this fact on the right. Select another passage in the source to create a new frame.'),
          ],
        }
      }

      return {
        icon: 'mdi-information-outline',
        parts: [
          text('Select a passage in the source text to create a frame, or click a frame to open it.'),
        ],
      }
    },
  },
}
</script>

<style scoped lang="css">
.status-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 4px 8px 4px 14px;
  border-radius: 4px;
  border-left: 4px solid var(--iou-primary);
  background: #eef3f8;
  color: var(--iou-text);
  font-size: 14px;
  line-height: 1.4;
  transition: background-color 0.15s;
}

.status-bar__icon {
  color: var(--iou-primary);
}

.status-bar__text {
  flex: 1 1 auto;
  min-width: 0;
}

.status-bar--active {
  border-left-color: var(--iou-accent);
  background: #fdf0e3;
}

.status-bar--active .status-bar__icon,
.status-bar__cancel {
  color: var(--iou-accent-dark);
}
</style>
