<template>
  <!-- component that allows for assigning a frame to a role -->
  <div class="role" :class="{ 'role--active': active }">
    <div class="role__label">{{ label }}</div>

    <div class="role__value">
      <div class="chip" v-for="frameInRole in frames" :key="frameInRole.id">
        <FrameChip :frame="frameInRole" @click="chipClicked(frameInRole)" />
        <q-btn
          round
          size="xs"
          flat
          color="grey-7"
          icon="mdi-close"
          @click="removeFrameFromRole(frameInRole)"
        >
          <q-tooltip class="iou-tip">Remove from {{ label.toLowerCase() }}</q-tooltip>
        </q-btn>
      </div>
      <div v-if="active" class="role__hint">
        Select text in the source, or click a fact in the Frames list
      </div>
      <div v-else-if="frames.length == 0" class="role__none">Not set</div>
    </div>

    <q-btn
      class="role__button"
      dense
      no-caps
      unelevated
      size="sm"
      :outline="!active"
      :color="active ? 'accent' : 'primary'"
      :icon="active ? 'mdi-close' : undefined"
      :label="buttonLabel"
      @click="toggleRoleSelection"
    />
  </div>
</template>

<script>
import FrameChip from './FrameChip.vue'
import { useRegelStore } from '../stores/regel.js'
export default {
  data: () => ({
    store: useRegelStore(),
  }),
  components: {
    FrameChip,
  },
  props: {
    frame: Object, //frame for which roles are assigned
    label: String, //name of role
    attribute: String, //attribute name of role in frame
    multipleFramesAllowed: Boolean, //indicates whether role can hold more than one frame
  },
  computed: {
    frames() {
      return this.frame[this.attribute]
        ? this.multipleFramesAllowed
          ? this.frame[this.attribute] //attribute is an array
          : [this.frame[this.attribute]] //attribute is a singleton, put it in an array
        : []
    },
    active() {
      return this.frame.activeField === this.attribute
    },
    buttonLabel() {
      if (this.active) return 'Cancel'
      if (this.multipleFramesAllowed) return 'Add'
      return this.frames.length > 0 ? 'Change' : 'Select'
    },
  },
  methods: {
    toggleRoleSelection() {
      // eslint-disable-next-line vue/no-mutating-props -- mutates a prop; app-wide pattern, TODO: replace with emit/store update
      this.frame.activeField = this.frame.activeField == this.attribute ? null : this.attribute
      this.store.booleanConstructBeingEdited = null
    },
    removeFrameFromRole(frameInRole) {
      if (this.multipleFramesAllowed) {
        const index = this.frame[this.attribute].findIndex((f) => f.id == frameInRole.id)
        // eslint-disable-next-line vue/no-mutating-props -- mutates a prop; app-wide pattern, TODO: replace with emit/store update
        this.frame[this.attribute].splice(index, 1)
      } else {
        // eslint-disable-next-line vue/no-mutating-props -- mutates a prop; app-wide pattern, TODO: replace with emit/store update
        this.frame[this.attribute] = null
      }
    },
    chipClicked(frame) {
      this.store.setFrameBeingEdited(frame)
    },
  },
}
</script>

<style lang="css" scoped>
.role {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 8px;
  min-height: 40px;
  margin: 0 -8px;
  padding: 4px 8px;
  border-left: 3px solid transparent;
  border-radius: 4px;
}

.role + .role {
  margin-top: 2px;
}

.role--active {
  background: #fdf0e3;
  border-left-color: var(--iou-accent);
}

.role__label {
  font-size: 13.5px;
  font-weight: 600;
}

.role__value {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
}

.role__hint {
  font-size: 12.8px;
  color: var(--iou-accent-dark);
}

.role__none {
  font-size: 13px;
  color: var(--iou-text-light);
}

.role__button {
  min-width: 64px;
}

.chip {
  display: flex;
  flex-direction: row;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

/* let long frame names shrink with an ellipsis instead of running into the button */
.chip > :first-child {
  min-width: 0;
}

.chip :deep(.frame-label) {
  max-width: 100% !important;
}
</style>
