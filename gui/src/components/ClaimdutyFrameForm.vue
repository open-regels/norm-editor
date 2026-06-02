<template>
  <q-card flat bordered v-if="frame">
    <q-card-section>
      <div class="row items-center">
        <div class="col-2">CLAIM-DUTY</div>
        <div class="col">
          <template v-if="sentences?.length == 0">
            <div class="text-italic">No source added yet</div>
          </template>
          <template v-else>
            <q-btn size="sm" flat @click="scrollToSource">Scroll to source</q-btn>
          </template>
        </div>
        <div class="col-1">
          <q-btn
            size="sm"
            round
            flat
            color="primary"
            icon="mdi-comment-text-outline"
            @click="showComments = !showComments"
          >
            <q-badge v-if="frame.comments.length > 0" color="primary" floating>{{
              frame.comments.length
            }}</q-badge>
            <q-tooltip class="text-subtitle2"> Comments </q-tooltip>
          </q-btn>
        </div>
      </div>

      <q-input
        v-model="frame.shortName"
        label="Short name"
        input-style="font-size: 12pt; font-weight:bold"
      />
      <q-input v-model="frame.fullName" label="Full name" autogrow />

      <div class="q-pa-md">
        <RoleSelector :frame="frame" attribute="duty" label="Duty" :multipleFramesAllowed="false" />
        <RoleSelector
          :frame="frame"
          attribute="claimant"
          label="Claimant"
          :multipleFramesAllowed="false"
        />
        <RoleSelector
          :frame="frame"
          attribute="holder"
          label="Duty holder"
          :multipleFramesAllowed="false"
        />
      </div>
    </q-card-section>
    <q-card-actions align="right">
      <template v-if="frameIsBeingDeleted">
        <div class="q-mr-sm">Are you sure you want to delete this frame?</div>
        <q-btn color="negative" @click="deleteFrame"
          >Yes
          <q-tooltip class="text-subtitle2"> Delete this frame </q-tooltip>
        </q-btn>
        <q-btn color="primary" @click="frameIsBeingDeleted = false">No</q-btn>
      </template>
      <template v-else>
        <q-btn color="negative" @click="frameIsBeingDeleted = true">Delete</q-btn>
        <q-btn color="primary" @click="closeFrame"
          >Close
          <q-tooltip class="text-subtitle2"> Any changes have been saved </q-tooltip>
        </q-btn>
      </template>
    </q-card-actions>
    <div class="flex flex-row items-center">
      <div class="frame-id">Frame id: {{ frame.id }}</div>
      <div class="col">
        <q-btn
          size="sm"
          round
          flat
          color="primary"
          :icon="
            idIsCopiedToClipboard
              ? 'mdi-clipboard-check-outline'
              : 'mdi-clipboard-arrow-left-outline'
          "
          @click="copyIdToClipboard"
        >
          <q-tooltip class="text-subtitle2">
            {{ idIsCopiedToClipboard ? 'Copied' : 'Copy to clipboard' }}
          </q-tooltip>
        </q-btn>
      </div>
    </div>
  </q-card>
  <CommentsList :fact="frame" :showComments="showComments" @closed="showComments = false" />
</template>

<script>
import RoleSelector from './RoleSelector.vue'
import CommentsList from './CommentsList.vue'
import BooleanConstructPanel from './BooleanConstructPanel.vue'
import SentenceList from './SentenceList.vue'
import { setVerticalPositionOfAnnotationLines } from '../helpers/underlining.js'
import { useRegelStore } from '../stores/regel'

export default {
  emits: ['closed'],
  data: () => ({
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
