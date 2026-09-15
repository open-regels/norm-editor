<template>
  <div v-if="frame" class="frame-form">
    <div class="frame-form__head">
      <span class="frame-form__type" :class="`bg-${colors.claim_duty}`">Claim-duty</span>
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
          This claim-duty is not linked to source text yet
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
        <span class="iou-group-label">Roles</span>
      </div>
      <RoleSelector :frame="frame" attribute="duty" label="Duty" :multipleFramesAllowed="false" />
      <RoleSelector :frame="frame" attribute="claimant" label="Claimant" :multipleFramesAllowed="false" />
      <RoleSelector :frame="frame" attribute="holder" label="Duty holder" :multipleFramesAllowed="false" />
    </div>

    <div class="frame-form__foot">
      <template v-if="frameIsBeingDeleted">
        <div class="text-negative text-weight-medium">Delete this claim-duty?</div>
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
import RoleSelector from './RoleSelector.vue'
import CommentsList from './CommentsList.vue'
import BooleanConstructPanel from './BooleanConstructPanel.vue'
import SentenceList from './SentenceList.vue'
import { setVerticalPositionOfAnnotationLines } from '../helpers/underlining.js'
import { useRegelStore } from '../stores/regel'
import { colors } from '../helpers/config.js'

export default {
  emits: ['closed'],
  data: () => ({
    colors: colors,
    showSource: false,
    store: useRegelStore(),
    showComments: false,
    frameIsBeingDeleted: false, //true when user clicked delete button
    idIsCopiedToClipboard: false,
  }),
  computed: {
    sourceDocuments() {
      return this.store.$state.sourceDocuments
    },
    displayedSourceDocument() {
      return this.store.displayedSourceDocument
    },
    frame() {
      return this.store.$state.frameBeingEdited
    },
    sentences() {
      return this.sourceDocuments.map((doc) => doc.getSentencesForFrame(this.frame)).flat()
    },
  },
  methods: {
    closeFrame() {
      this.frame.activeField = null
      this.store.removeFrameFromEditList(this.frame)
    },
    deleteFrame() {
      this.frameIsBeingDeleted = null
      this.store.removeFrame(this.frame)
      setVerticalPositionOfAnnotationLines(this.store.$state.displayedSourceDocument)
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
  components: {
    RoleSelector,
    CommentsList,
  },
}
</script>
