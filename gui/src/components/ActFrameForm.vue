<template>
  <div v-if="frame" class="frame-form">
    <div class="frame-form__head">
      <span class="frame-form__type" :class="`bg-${colors.act}`">Act</span>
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
          This act is not linked to source text yet
        </q-tooltip>
      </q-btn>
      <q-btn flat round dense color="primary" icon="mdi-comment-text-outline" @click="showComments = !showComments">
        <q-badge v-if="frame.comments.length > 0" color="accent" floating>{{ frame.comments.length }}</q-badge>
        <q-tooltip class="iou-tip">Comments</q-tooltip>
      </q-btn>
    </div>

    <div class="frame-form__section">
      <q-input
        v-model="frame.shortName"
        label="Short name"
        input-style="font-weight: 600"
        :hint="frame.generateLabelAutomatically ? 'Generated from the roles below until you type your own name' : undefined"
        @update:model-value="userChangedLabel"
        @blur="updateLabel"
        clearable
      />
      <q-input v-model="frame.fullName" label="Full name" autogrow class="q-mt-sm" />
    </div>

    <div class="frame-form__section">
      <div class="frame-form__section-head">
        <span class="iou-group-label">Roles</span>
        <q-space />
        <template v-if="sentences?.length > 0">
          <q-select v-model="selectedModel" :options="nlpModels" dense options-dense borderless emit-value map-options
            class="nlp-model" />
          <q-btn outline dense no-caps size="sm" color="primary" icon="mdi-text-recognition" label="Detect roles"
            :loading="nlpIsBusy" @click.stop="applyNlpToSource" @mouseup.stop>
            <q-tooltip anchor="bottom middle" class="iou-tip">
              Suggest the roles of this act from its source text.<br />This feature is still experimental, so use
              it with caution.
            </q-tooltip>
            <template v-slot:loading>
              <q-spinner-gears />
            </template>
          </q-btn>
        </template>
      </div>
      <RoleSelector :frame="frame" attribute="action" label="Action" :multipleFramesAllowed="false" />
      <RoleSelector :frame="frame" attribute="actor" label="Actor" :multipleFramesAllowed="false" />
      <RoleSelector :frame="frame" attribute="object" label="Object" :multipleFramesAllowed="false" />
      <RoleSelector :frame="frame" attribute="recipient" label="Recipient" :multipleFramesAllowed="false" />
    </div>

    <div class="frame-form__section">
      <div class="frame-form__section-head">
        <span class="iou-group-label">Precondition</span>
      </div>
      <div class="frame-form__hint">What must be true before the act can be performed.</div>
      <TreeviewBooleanConstruct :boolean-construct="frame.precondition"></TreeviewBooleanConstruct>
    </div>

    <div class="frame-form__section">
      <div class="frame-form__section-head">
        <span class="iou-group-label">Postcondition</span>
      </div>
      <RoleSelector :frame="frame" attribute="creates" label="Creates" :multipleFramesAllowed="true" />
      <RoleSelector :frame="frame" attribute="terminates" label="Terminates" :multipleFramesAllowed="true" />
    </div>

    <div class="frame-form__foot">
      <template v-if="frameIsBeingDeleted">
        <div class="text-negative text-weight-medium">Delete this act?</div>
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
import SentenceList from './SentenceList.vue'
import CommentsList from './CommentsList.vue'
import BooleanConstructPanel from './BooleanConstructPanel.vue'
import { setVerticalPositionOfAnnotationLines } from '../helpers/underlining.js'
import { fetchNlpPrediction } from '../services/ApiServices.js'
import {
  getSelectedRangeAsSnippets,
  splitAndReturnSelectedSnippets,
} from '../helpers/annotating.js'
import { Annotation } from '../model/annotation'
import TreeviewBooleanConstruct from './TreeviewBooleanConstruct.vue'
import { useRegelStore } from '../stores/regel'
import { alertWidget } from '../helpers/alertWidget.js'
import { colors } from '../helpers/config.js'

export default {
  emits: ['closed'],
  data: () => ({
    colors: colors,
    store: useRegelStore(),
    showSource: false,
    showComments: false,
    frameIsBeingDeleted: false, //true when user clicked delete button
    nlpRoleToSubtype: {
      Actor: 'agent',
      Recipient: 'agent',
      Action: 'action',
      Object: 'object',
      Duty: 'duty',
    },
    //available NLP models for the role-detection dropdown; add more entries here
    selectedModel: 'bertje_2022_e4',
    nlpModels: [
      { label: 'BERTje (2022)', value: 'bertje_2022_e4' },
      { label: 'legal-bert-dutch-english', value: 'legal-bert-dutch-english' },
    ],
    idIsCopiedToClipboard: false,
  }),
  mounted() {
    this.updateLabel()
  },
  computed: {
    sourceDocuments() {
      return this.store.$state.sourceDocuments
    },
    displayedSourceDocument() {
      return this.store.$state.displayedSourceDocument
    },
    frame() {
      return this.store.$state.frameBeingEdited
    },
    sentences() {
      return this.sourceDocuments.map((doc) => doc.getSentencesForFrame(this.frame)).flat()
    },
    annotationBeingEdited() {
      return this.store.$state.annotationBeingEdited
    },
    booleanConstructBeingEdited() {
      return this.store.$state.booleanConstructBeingEdited
    },
    nlpIsBusy() {
      //if nlp is not ready for one or more of this act's sentences, return true
      return this.sentences.some((s) => s.loading)
    },
  },
  methods: {
    closeFrame() {
      this.frame.activeField = null
      this.store.$state.booleanConstructBeingEdited = null
      this.store.removeFrameFromEditList(this.frame)
    },
    deleteFrame() {
      this.frameIsBeingDeleted = null
      this.store.removeFrame(this.frame)
      setVerticalPositionOfAnnotationLines(this.displayedSourceDocument)
    },
    //scroll to source of frame, in source panel
    scrollToSource() {
      const sentenceToScrollTo = this.sentences[0]
      //show correct source
      this.store.$state.displayedSourceDocument = sentenceToScrollTo.sourceDocument
      //scroll to sentence
      this.store.$state.sentenceToScrollTo = sentenceToScrollTo
    },
    userChangedLabel() {
      //when clearing, label is null, set it to "" instead
      if (this.frame.shortName == null) {
        this.frame.shortName = ''
      }
      //stop generating label automatically when user types their own label
      //when user deletes label, set auto generating to true
      this.frame.generateLabelAutomatically = this.frame.shortName.length === 0
    },
    updateLabel() {
      //somehow, updateLabel is triggered from 'watch' when panel is closed and frame is null
      //therefore: check for frame equals null
      if (this.frame && this.frame.generateLabelAutomatically) {
        this.frame.generateLabel()
      }
    },
    async sendDataToNlp(sentence) {
      // fetch the NLP prediction for a single sentence; loading drives nlpIsBusy
      sentence.loading = true
      var response = await fetchNlpPrediction(sentence.text, this.selectedModel).then(function (response) {
        return response
      }).catch(function (response) {
        return { "text": sentence, "error": "Model not found." }
      }).finally(function () { sentence.loading = false })
      // sentence.loading = false
      return response
    },
    async applyNlpToSource() {
      // gather predictions for each source sentence, then open the review modal.
      // The user reviews/accepts recommendations in NlpModal, which integrates
      // accepted ones into the interpretation.
      const results = []
      for (const sentence of this.sentences) {
        const response = await this.sendDataToNlp(sentence)
        if (response?.predicted_entities === undefined) {
          alertWidget("error", "Model not present on filesystem.")
          break;
        }
        results.push({ sentence, predictions: response?.predicted_entities })
      }

      this.store.setNlpResults(results)
      this.store.setNlpModal(true)
    },
    copyIdToClipboard() {
      navigator.clipboard.writeText(this.frame.id)
      this.idIsCopiedToClipboard = true
    },
  },
  watch: {
    'frame.action'() {
      this.updateLabel()
    },
    'frame.object'() {
      this.updateLabel()
    },
    'frame.actor'() {
      this.updateLabel()
    },
    'frame.recipient'() {
      this.updateLabel()
    },
  },
  components: {
    TreeviewBooleanConstruct,
    RoleSelector,
    SentenceList,
    CommentsList,
    BooleanConstructPanel,
  },
}
</script>

<style lang="css" scoped>
.nlp-model {
  min-width: 150px;
  font-size: 13px;
}
</style>
