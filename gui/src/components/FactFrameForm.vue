<template>
  <div v-if="frame" class="frame-form">
    <div class="frame-form__head">
      <span class="frame-form__type" :class="`bg-${frameColor}`">Fact</span>
      <q-space />
      <q-btn
        flat
        dense
        no-caps
        size="sm"
        color="primary"
        icon="mdi-crosshairs-gps"
        label="Show in source"
        :disable="sentences.length == 0"
        @click="scrollToSource"
      >
        <q-tooltip v-if="sentences.length == 0" class="iou-tip">
          This fact is not linked to source text yet
        </q-tooltip>
      </q-btn>
      <q-btn flat round dense color="primary" icon="mdi-comment-text-outline" @click="showComments = !showComments">
        <q-badge v-if="frame.comments.length > 0" color="accent" floating>{{ frame.comments.length }}</q-badge>
        <q-tooltip class="iou-tip">Comments</q-tooltip>
      </q-btn>
    </div>
    <div class="frame-form__section">
      <q-input v-model="frame.shortName" label="Short name" input-style="font-weight: 600" />
      <q-input v-model="frame.fullName" label="Full name" autogrow class="q-mt-sm" />
    </div>

    <div class="frame-form__section">
      <div class="frame-form__section-head">
        <span class="iou-group-label">Subtypes</span>
      </div>
      <div class="frame-form__hint q-mb-sm">What kind of fact is this? Choose one or more.</div>
      <div class="row q-gutter-xs">
        <q-chip
          v-for="(subType, subTypeId) in frameTypes.fact.subTypes"
          :key="subTypeId"
          clickable
          dense
          square
          :outline="!frame.subTypeIds.includes(subTypeId)"
          :color="frame.subTypeIds.includes(subTypeId) ? colors[subTypeId] : 'grey-7'"
          :text-color="frame.subTypeIds.includes(subTypeId) ? 'white' : 'grey-8'"
          :icon="frame.subTypeIds.includes(subTypeId) ? 'mdi-check' : icons[subTypeId]"
          :label="subType.label"
          :aria-pressed="frame.subTypeIds.includes(subTypeId)"
          @click="setSubType(subTypeId)"
        />
      </div>
    </div>

    <div v-if="frame.isComplex" class="frame-form__section">
      <div class="frame-form__section-head">
        <span class="iou-group-label">Subdivision</span>
      </div>
      <TreeviewBooleanConstruct :boolean-construct="frame.subdivision"></TreeviewBooleanConstruct>
    </div>

    <div class="frame-form__foot">
      <template v-if="frameIsBeingDeleted">
        <div class="text-negative text-weight-medium">Delete this fact?</div>
        <q-space />
        <q-btn flat no-caps color="primary" label="Keep" @click="frameIsBeingDeleted = false" />
        <q-btn unelevated no-caps color="negative" label="Delete" @click="deleteFrame" />
      </template>
      <template v-else>
        <div class="frame-form__id">
          <span class="ellipsis">{{ frame.id }}</span>
          <q-btn size="sm" round flat dense color="grey-7"
            :icon="idIsCopiedToClipboard ? 'mdi-clipboard-check-outline' : 'mdi-content-copy'"
            @click="copyIdToClipboard">
            <q-tooltip class="iou-tip">{{ idIsCopiedToClipboard ? 'Copied' : 'Copy frame id' }}</q-tooltip>
          </q-btn>
        </div>
        <q-btn flat no-caps color="negative" icon="mdi-delete-outline" label="Delete" @click="frameIsBeingDeleted = true" />
        <q-btn unelevated no-caps color="primary" label="Close" @click="closeFrame">
          <q-tooltip class="iou-tip">Changes are saved as you type</q-tooltip>
        </q-btn>
      </template>
    </div>
  </div>

  <CommentsList :fact="frame" :showComments="showComments" @closed="showComments = false" />
</template>

<script>
import { icons, colors, getFrameColor } from '../helpers/config.js'
import CommentsList from './CommentsList.vue'
import SentenceList from './SentenceList.vue'
import BooleanConstructPanel from './BooleanConstructPanel.vue'
import { BooleanConstruct } from '../model/booleanConstruct.js'
import { frameTypes } from '../model/frame'
import { setVerticalPositionOfAnnotationLines } from '../helpers/underlining.js'
import TreeviewBooleanConstruct from './TreeviewBooleanConstruct.vue'
import { useRegelStore } from '../stores/regel.js'

export default {
  emits: ['closed'],
  data: () => ({
    store: useRegelStore(),
    icons: icons,
    colors: colors,
    subdivided: false,
    showSource: false,
    showComments: false,
    frameTypes: frameTypes,
    frameIsBeingDeleted: false, //true when user clicked delete button
    idIsCopiedToClipboard: false,
  }),
  computed: {
    sourceDocuments() {
      return this.store.sourceDocuments
    },
    displayedSourceDocument() {
      return this.store.displayedSourceDocument
    },
    frame() {
      return this.store.frameBeingEdited
    },
    frameColor() {
      return getFrameColor(this.frame)
    },
    sentences() {
      return this.sourceDocuments.map((doc) => doc.getSentencesForFrame(this.frame)).flat()
    },
  },
  methods: {
    closeFrame() {
      this.store.booleanConstructBeingEdited = null
      this.store.removeFrameFromEditList(this.frame)
    },
    deleteFrame() {
      this.frameIsBeingDeleted = null
      this.store.removeFrame(this.frame)
      setVerticalPositionOfAnnotationLines(this.store.$state.displayedSourceDocument)
    },
    toggleSubdivision() {
      if (this.subdivided) {
        if (!this.frame.booleanConstruct) {
          this.frame.booleanConstruct = new BooleanConstruct()
          this.frame.booleanConstruct.addEmptyChild()
        }
      } else {
        this.frame.booleanConstruct = null
      }
    },
    setSubType(subTypeId) {
      const index = this.frame.subTypeIds.indexOf(subTypeId)
      if (index == -1) {
        this.frame.subTypeIds.push(subTypeId)
      } else {
        this.frame.subTypeIds.splice(index, 1)
      }
    },
    //scroll to source of frame, in source panel
    scrollToSource() {
      const sentenceToScrollTo = this.sentences[0]
      //show correct source
      this.store.$state.displayedSourceDocument = sentenceToScrollTo.sourceDocument
      //scroll to sentence
      this.store.$state.sentenceToScrollTo = sentenceToScrollTo
    },
    copyIdToClipboard() {
      navigator.clipboard.writeText(this.frame.id)
      this.idIsCopiedToClipboard = true
    },
  },
  components: { TreeviewBooleanConstruct, BooleanConstructPanel, CommentsList, SentenceList },
}
</script>
