<!-- read-only details of the frame selected in the visualization: its roles, conditions and
     how it relates to the other frames -->
<template>
  <section class="iou-pane">
    <template v-if="frame">
      <div class="iou-pane__head details-head">
        <span class="frame-form__type" :class="`bg-${frameColor}`">{{ typeLabel }}</span>
        <q-space />
        <q-btn flat round dense color="grey-7" icon="mdi-close" @click="$emit('select', null)">
          <q-tooltip class="iou-tip">Close details</q-tooltip>
        </q-btn>
      </div>

      <div class="iou-pane__body">
        <div class="frame-form__section">
          <div class="details-title">{{ frame.shortName || `Untitled ${typeLabel.toLowerCase()}` }}</div>
          <div v-if="frame.fullName" class="frame-form__hint q-mt-xs">{{ frame.fullName }}</div>
          <div class="row q-gutter-sm q-mt-sm">
            <q-btn outline dense no-caps size="sm" color="primary" icon="mdi-pencil-outline" label="Open in editor"
              class="q-px-sm" @click="openInEditor" />
            <q-btn v-if="inNetwork" flat dense no-caps size="sm" color="grey-8" icon="mdi-eye-off-outline"
              label="Hide from network" class="q-px-sm" @click="$emit('hide', frame)" />
          </div>
        </div>

        <!-- acts and claim-duties -->
        <template v-if="roles.length > 0">
          <div class="frame-form__section">
            <div class="frame-form__section-head"><span class="iou-group-label">Roles</span></div>
            <div v-for="role in roles" :key="role.attribute" class="details-row">
              <div class="details-row__label">{{ role.label }}</div>
              <div class="details-row__value">
                <FrameChip v-if="role.frame" :frame="role.frame" @frameclicked="$emit('select', role.frame)" />
                <span v-else class="details-none">Not set</span>
              </div>
            </div>
          </div>
        </template>

        <template v-if="frame.typeId == 'act'">
          <div class="frame-form__section">
            <div class="frame-form__section-head"><span class="iou-group-label">Precondition</span></div>
            <div v-if="frame.precondition.isEmpty" class="details-none">None: the act can always be performed</div>
            <FactOrBooleanConstructPlot v-else :key="frame.id" :factOrBooleanConstruct="frame.precondition" />
          </div>

          <div class="frame-form__section">
            <div class="frame-form__section-head"><span class="iou-group-label">Postcondition</span></div>
            <div v-for="part in postcondition" :key="part.label" class="details-row">
              <div class="details-row__label">{{ part.label }}</div>
              <div class="details-row__value">
                <FrameChip v-for="f in part.frames" :key="f.id" :frame="f" @frameclicked="$emit('select', f)" />
                <span v-if="part.frames.length == 0" class="details-none">Nothing</span>
              </div>
            </div>
          </div>
        </template>

        <!-- dependencies between acts, from the network -->
        <div v-if="frame.typeId == 'act'" class="frame-form__section">
          <div class="frame-form__section-head"><span class="iou-group-label">Dependencies</span></div>
          <div class="frame-form__hint q-mb-xs">Enabled by: acts that create something this act needs</div>
          <FrameChip v-for="f in enabledBy" :key="f.id" :frame="f" block :selected="false"
            @frameclicked="$emit('select', f)" />
          <div v-if="enabledBy.length == 0" class="details-none q-mb-sm">No acts</div>
          <div class="frame-form__hint q-mt-sm q-mb-xs">Enables: acts that need something this act creates</div>
          <FrameChip v-for="f in enables" :key="f.id" :frame="f" block :selected="false"
            @frameclicked="$emit('select', f)" />
          <div v-if="enables.length == 0" class="details-none">No acts</div>
        </div>

        <!-- facts -->
        <div v-if="frame.typeId == 'fact'" class="frame-form__section">
          <div class="frame-form__section-head"><span class="iou-group-label">Subtypes</span></div>
          <div v-if="frame.subTypeIds.length > 0" class="row q-gutter-xs">
            <q-chip v-for="subTypeId in frame.subTypeIds" :key="subTypeId" dense square :color="colors[subTypeId]"
              text-color="white" :icon="icons[subTypeId]" :label="frameTypes.fact.subTypes[subTypeId].label" />
          </div>
          <div v-else class="details-none">None</div>
        </div>

        <!-- where facts and claim-duties are used -->
        <div v-if="frame.typeId != 'act'" class="frame-form__section">
          <div class="frame-form__section-head"><span class="iou-group-label">Used by</span></div>
          <div v-for="usage in usages" :key="usage.frame.id" class="details-usage">
            <FrameChip :frame="usage.frame" block :selected="false" @frameclicked="$emit('select', usage.frame)" />
            <div class="details-usage__relations">{{ usage.relations.join(', ') }}</div>
          </div>
          <div v-if="usages.length == 0" class="details-none">Not used by any act or claim-duty</div>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="iou-pane__head">
        <q-icon name="mdi-card-text-outline" size="20px" color="primary" />
        <div class="iou-pane__title">Details</div>
      </div>
      <div class="iou-pane__body">
        <div class="iou-empty">
          <q-icon name="mdi-cursor-default-click-outline" size="48px" />
          <p class="q-mt-md">
            Click an act or claim-duty in the network, or any frame in the list, to see its roles,
            conditions and how it relates to other frames.
          </p>
        </div>
      </div>
    </template>
  </section>
</template>

<script>
import FrameChip from './FrameChip.vue'
import FactOrBooleanConstructPlot from './FactOrBooleanConstructPlot.vue'
import { colors, icons, getFrameColor } from '../helpers/config.js'
import { rolesOf, usagesOf } from '../helpers/frameRelations.js'
import { frameTypes } from '../model/frame.js'
import { useRegelStore } from '../stores/regel.js'

export default {
  props: {
    frame: Object, //selected frame, or null
  },
  emits: ['select', 'hide'],
  data: () => ({
    store: useRegelStore(),
    colors: colors,
    icons: icons,
    frameTypes: frameTypes,
  }),
  components: {
    FrameChip,
    FactOrBooleanConstructPlot,
  },
  computed: {
    typeLabel() {
      return frameTypes[this.frame.typeId].label
    },
    frameColor() {
      return getFrameColor(this.frame)
    },
    roles() {
      return rolesOf(this.frame)
    },
    postcondition() {
      return [
        { label: 'Creates', frames: this.frame.creates },
        { label: 'Terminates', frames: this.frame.terminates },
      ]
    },
    node() {
      return this.store.network?.nodes.find((n) => n.frame.id == this.frame.id) ?? null
    },
    inNetwork() {
      return this.node != null
    },
    enabledBy() {
      return this.node ? this.node.incomingLinks.map((l) => l.source.frame) : []
    },
    enables() {
      return this.node ? this.node.outgoingLinks.map((l) => l.target.frame) : []
    },
    usages() {
      return usagesOf(this.frame, this.store.frames)
    },
  },
  methods: {
    openInEditor() {
      this.store.setFrameBeingEdited(this.frame)
      this.$router.push({ name: 'interpretation' })
    },
  },
}
</script>

<style scoped>
.details-head {
  padding-left: 16px;
}

.details-title {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.details-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  align-items: center;
  column-gap: 8px;
  min-height: 32px;
}

.details-row__label {
  font-size: 13.5px;
  font-weight: 600;
}

.details-row__value {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
}

.details-row__value :deep(.frame-label) {
  max-width: 100% !important;
}

.details-none {
  font-size: 13px;
  color: var(--iou-text-light);
}

.details-usage + .details-usage {
  margin-top: 2px;
}

.details-usage__relations {
  padding: 0 0 4px 29px;
  font-size: 12px;
  color: var(--iou-text-light);
}
</style>
