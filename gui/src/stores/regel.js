import { Fact } from '../model/fact.js'
import { Act } from '../model/act.js'
import { Claimduty } from '../model/claimduty.js'
import fileSaver from 'file-saver'
// import LoadSaveInterpretationBanner from "./LoadSaveIntepretationBanner.vue"
import { convertInterpretationToJson, parseJsonToInterpretation } from '../helpers/importExport.js'
import { json, text } from 'd3-fetch'
import { SourceDocument } from '../model/sourceDocument.js'
import { v4 as uuid4 } from 'uuid'
import {
  convertToRDF,
  convertRDFToJSON,
  getTasksFromTriply,
  getTaskFromTriply,
  saveTask,
} from '../services/ApiServices.js'
import { getSourceList, getSourceFromTriply } from '../services/ApiServices.js'
import { alertWidget } from '../helpers/alertWidget.js'
import { QSpinnerGears } from 'quasar'
import { Task } from '../model/task.js'
// Create a new store instance.

import { defineStore } from 'pinia'

export const useRegelStore = defineStore('regel', {
  state() {
    return {
      views: [
        {
          id: 0,
          label: "Set task",
          routeName: 'task',
          completed: false,
          icon: 'mdi-head-dots-horizontal-outline',
          nextView: 1,
          previousView: undefined
        },
        {
          id: 1,
          label: "Collect sources",
          routeName: 'sources',
          completed: false,
          icon: 'mdi-bookmark-box-multiple-outline',
          nextView: 2,
          previousView: 0
        },
        {
          id: 2,
          label: "Interpret sources",
          routeName: 'interpretation',
          completed: false,
          icon: 'mdi-thought-bubble-outline',
          nextView: 3,
          previousView: 1
        },
        {
          id: 3,
          label: "View interpretation",
          routeName: 'visualization',
          completed: false,
          icon: 'mdi-file-tree',
          nextView: 4,
          previousView: 2
        },
        {
          id: 4,
          label: "Make interpretations executable",
          routeName: 'executable',
          completed: false,
          icon: 'mdi-timeline-check-outline',
          nextView: 5,
          previousView: 3
        },
        {
          id: 5,
          label: "Execute task",
          routeName: 'execute',
          completed: false,
          icon: 'mdi-playlist-check',
          nextView: undefined,
          previousView: 4
        },
      ],
      frames: [], //list of frames in interpretation
      frameBeingEdited: null, //frame for which editor-pane is opened
      framesOpenInEditor: [], //list of frames in edit mode. any new frames are not saved to the frames list.
      booleanConstructBeingEdited: null, //boolean-field being edited, so we can add clicked frame to it
      sourceDocuments: [], // documents that are used in the current interpretation
      sentenceToScrollTo: null, // sentence that should be visible in source panel, because 'scroll to source' is clicked in frame editor
      displayedSourceDocument: null, //document that is currently showing in the source view
      annotationBeingEdited: null, //annotation for which source text has been selected / is being selected
      annotationToBeAddedToExistingFrame: null, //annotation selected to be added to an existing frame
      addingAnnotationToExistingFrame: false, //true if user is in the process of selecting a frame to add the annotationBeingEdited to
      selectedSnippet: null, // selected snippet in the source text
      clickedPosition: null,
      availableSources: [], //list of sources available in repo
      availableSourcesInTripleStore: [], //list of sources available in triple store
      task: null,
      sourceViewIsCollapsed: false, //whether or not the panel showing the source is collapsed
      frameFilter: {}, //for each frame type and sub types: whether or not the user selected the frame type (for filtering in network view)
      showDependenciesBetweenActs: false, //whether or not to show dependeny relations 'Before' between acts
      availableTasksInTripleStore: [], // list of tasks available at TriplyDB
      showTaskOverview: false,
      selectedNode: new Object(), //node that is selected in the network visualization
      network: null, //network model for the node-link visualization
      networkZoomTransform: null, // default zoom transform for the network view
      showNlpModal: false, // whether or not the NLP modal is open
      nlpResults: [], // array of sentences to be sent to the NLP model
    }
  },
  actions: {
    //add new frame to list of frames being edited. does not permanently store
    //the frame to the frames list yet. storing permanently is done when the save
    //button in the frame editor is clicked.
    addNewFrame({ frameTypeId, subTypeId, annotation, openInEditor, initialLabel }) {
      let frame
      switch (frameTypeId) {
        case 'fact':
          frame = new Fact(initialLabel)
          break
        case 'act':
          frame = new Act()
          break
        case 'claim_duty':
          frame = new Claimduty()
          break
      }
      frame.typeId = frameTypeId
      // facts carry subtypes in the subTypeIds array (the canonical field used by
      // the editor, frame list and visualization). Push rather than set a singular field.
      if (subTypeId && !frame.subTypeIds.includes(subTypeId)) {
        frame.subTypeIds.push(subTypeId)
      }

      if (annotation) {
        annotation.frame = frame
      }

      this.$state.frames = [...this.$state.frames, frame]

      if (this.$state.booleanConstructBeingEdited) {
        this.$state.booleanConstructBeingEdited.frame = frame
        this.$state.booleanConstructBeingEdited = null
      }

      if (openInEditor) {
        this.setFrameBeingEdited(frame)
      }
    },
    setFrameBeingEdited(frame) {
      this.$state.frameBeingEdited = frame
      if (!this.$state.framesOpenInEditor.some((f) => f.id == frame.id)) {
        this.$state.framesOpenInEditor.push(frame)
      }
    },
    removeFrameFromEditList(frame) {
      //remove the frame from the list of frames that are open in the editor
      const index = this.$state.framesOpenInEditor.findIndex((f) => f.id == frame.id)
      this.$state.framesOpenInEditor.splice(index, 1)
      //if there are any frames left open in the editor, set frameBeingEdited to
      //the last of those. else set frameBeingEdited to null.s
      this.$state.frameBeingEdited =
        this.$state.framesOpenInEditor.length > 0
          ? this.$state.framesOpenInEditor[this.$state.framesOpenInEditor.length - 1]
          : null
    },
    createNewFrameViaNlp({ frameType, annotation, subType, role }) {
      let frame = new Fact()
      if (annotation) {
        annotation.frame = frame
      }
      frame.type = frameType
      //frame.label = frame.fact.substring(0, 20);

      subType === 'Agent' ? frame.comments.push(`Recommended role by the NLP model: ${role}`) : null

      frame.subType = frameType.subTypes.filter((d) => d.id == subType.toLowerCase())[0]
      frame['id'] = uuid4()
      this.$state.frames = [...this.$state.frames, frame]
    },
    removeFrame(frame) {
      //check if frame in editing list
      const openFrameIndex = this.$state.framesOpenInEditor.findIndex((f) => f.id == frame.id)
      if (openFrameIndex != -1) {
        this.$state.framesOpenInEditor.splice(openFrameIndex, 1)
      }
      if (this.$state.frameBeingEdited.id == frame.id) {
        const nrFramesOpen = this.$state.framesOpenInEditor.length
        //if frame is the one being edited, assign other frame
        //to be open in editor, if there are any other frames being edited
        this.$state.frameBeingEdited =
          nrFramesOpen > 0 ? this.$state.framesOpenInEditor[nrFramesOpen - 1] : null
        this.$state.booleanConstructBeingEdited = null
      }
      //remove frame from frames list
      const frameIndex = this.$state.frames.findIndex((f) => f.id == frame.id)
      if (frameIndex != -1) {
        this.$state.frames.splice(frameIndex, 1)
      }

      //remove frame from any attribute of frames of type 'relation' and from
      //any boolean construct in a frame
      this.$state.frames.forEach((f) => f.deleteReferencesToFrame(frame))

      //remove annotations that have this frame as their frame, in all source documents
      this.$state.sourceDocuments.forEach((doc) => doc.deleteAnnotationsForFrame(frame))
    },
    deleteAnnotation(annotation) {
      //go through all snippets and remove annotation from them, if they contain the annotation
      this.$state.sourceDocuments.forEach((doc) => {
        doc.deleteAnnotation(annotation)
      })
    },
    setTaskOverview(status) {
      this.$state.showTaskOverview = status
    },
    setNetwork(network) {
      this.$state.network = network
    },
    setNetworkZoom(zoom) {
      this.$state.networkZoomTransform = zoom
    },
    setNlpModal(value) {
      this.$state.showNlpModal = value
    },
    setNlpResults(payload) {
      if (Array.isArray(payload)) {
        // Reset the array if an array is passed
        this.$state.nlpResults = payload
      } else {
        // Otherwise, push the single sentence
        this.$state.nlpResults.push(payload)
      }
    },

    loadInterpretationForDebugging() {
      json(`./sources.json`).then((data) => {
        this.$state.availableSources = data
        text('./interpretation_DEBUG/interpretation.json').then((data) => {
          this.loadInterpretation(data)
        })
      })
    },
    //read sources that are available on server
    //depricated as soon as these sources are available in triple store
    readAvailableSources() {
      json(`./sources.json`).then((data) => {
        this.$state.availableSources = data
      })
    },
    async readAvailableSourcesInTripleStore() {
      if (this.$state.availableSourcesInTripleStore.length > 0) {
        console.log("Available sources in triple store already loaded.")
        return
      }
      this.$state.availableSourcesInTripleStore = await getSourceList()
    },
    //reads source
    async addSource(sourceDescription) {
      // retrieving sourcefile
      await json(sourceDescription.fileName).then((jsonLdObject) => {
        this.createSourceDocFromJsonLD(jsonLdObject)
      })
    },
    async addSourceFromTriply(sourceDescription) {
      // showing notification dialog
      const notification = alertWidget('loading', 'retrieving source...')
      // getting interpretation

      const jsonLdObject = await getSourceFromTriply(sourceDescription)
      await this.createSourceDocFromJsonLD(jsonLdObject)
      // updating the notification
      if (jsonLdObject) {
        alertWidget({
          message: 'The source has been retrieved successfully!',
          color: 'teal',
          icon: 'mdi-check-circle-outline',
          position: 'top',
          spinner: false,
          timeout: 0,
          actions: [
            {
              label: 'Dismiss',
              color: 'white',
            },
          ],
        })
      }
    },
    // load interpretation/task from Triply
    async addTaskFromTriply(taskIri) {
      // show loading indication
      const notification = alertWidget('loading', 'Retrieving task...')
      const interpretation = await getTaskFromTriply(taskIri).then((response) => {
        return convertRDFToJSON(response.body, false)
      }).then((jsonString) => {
        return this.loadInterpretation(jsonString)
      }).catch((error) => {
        console.error('Error retrieving task from Triply: ', error)
        alertWidget('error', 'An error occurred while retrieving the task from Triply. ' + error)
      })

      if (typeof (interpretation) === 'object') {
        //update notification widget
        alertWidget({
          message: 'The task has been loaded successfully!',
          color: 'teal',
          icon: 'mdi-check-circle-outline',
          position: 'top',
          spinner: false,
          timeout: 0,
          actions: [
            {
              label: 'Dismiss',
              color: 'white',
            },
          ],
        })
      }
    },
    async readAvailableTasksInTripleStore() {
      this.$state.availableTasksInTripleStore = await getTasksFromTriply()
    },
    async setAvailableTasksInTripleStore(tasks) {
      this.$patch({
        availableTasksInTripleStore: tasks,
      })
    },
    async setAvailableSourcesInTripleStore(sources) {
      this.$patch({
        availableSourcesInTripleStore: sources,
      })
    },

    async createSourceDocFromJsonLD(jsonLdObject) {
      const sourceDoc = new SourceDocument(jsonLdObject.body)
      //todo: check if sourceDoc is already in list
      this.$state.sourceDocuments = [...this.$state.sourceDocuments, sourceDoc]
      //sort alphabetically on title
      this.$state.sourceDocuments.sort((d1, d2) => d1.title.localeCompare(d2.title))
      this.$state.sourceDocuments
    },
    createAct() {
      this.$state.frameBeingEdited = new Act()
    },
    saveInterpretationAsJson() {
      //combine frames that are saved with frames open in editor
      //keep unique list of frames
      const allFrames = this.$state.frames
        .concat(this.$state.framesOpenInEditor)
        .filter((frame, index, array) => array.findIndex((f) => f.id == frame.id) === index)

      //ones and open in the editor
      const jsonString = JSON.stringify(
        convertInterpretationToJson(this.$state.task, allFrames, this.$state.sourceDocuments),
      )
      const blob = new Blob([jsonString], {
        type: 'text/plain;charset=utf-8',
      })
      const dateString = new Date().toISOString().substring(0, 19)
      fileSaver.saveAs(blob, `${dateString}_interpretation.json`)
    },
    async saveInterpretationAsTrig() {
      //set loading indication
      const notification = alertWidget('loading', 'saving...')

      //combine frames that are saved with frames open in editor
      //keep unique list of frames
      const allFrames = this.$state.frames
        .concat(this.$state.framesOpenInEditor)
        .filter((frame, index, array) => array.findIndex((f) => f.id == frame.id) === index)

      //ones and open in the editor
      const jsonString = JSON.stringify(
        convertInterpretationToJson(this.$state.task, allFrames, this.$state.sourceDocuments),
      )
      const response = await convertToRDF(jsonString, false)
      // dismiss notification
      alertWidget()
      response
        ? alertWidget(
          'success',
          'The task has been converted to RDF successfully! You can now save it locally.',
        )
        : alertWidget('error', 'An error occurred while saving the task to rdf!')
      const blob = new Blob([response], {
        type: 'application/trig;charset=utf-8',
      })
      const dateString = new Date().toISOString().substring(0, 10)
      saveAs(blob, `${dateString}_interpretation.trig`)
    },
    loadInterpretation(jsonText) {
      const interpretation = parseJsonToInterpretation(jsonText)
      this.$state.task = interpretation.task
      this.$state.sourceDocuments = interpretation.sourceDocs
      this.$state.frames = interpretation.frames
      //reset selection
      this.$state.frameBeingEdited = null
      this.$state.framesOpenInEditor = []
      this.$state.booleanConstructBeingEdited = null
      return interpretation
    },
    async loadInterpretationFromRDF(rdfText) {
      //set loading indication
      const notification = alertWidget('loading', 'loading task...')


      const jsonString = await convertRDFToJSON(rdfText, false)



      this.loadInterpretation(this.$state, jsonString)
      //dismiss notification
      alertWidget()
      jsonString
        ? alertWidget('success', 'The task has been loaded successfully!')
        : alertWidget('error', 'An error occurred while loading the interpretation to rdf!')
    },
    async saveInterpretationTriply(context) {
      // show loading indication
      const notification = alertWidget('loading', 'processing...')

      // first convert the interpretation to triples
      //combine frames that are saved with frames open in editor
      //keep unique list of frames
      const allFrames = this.$state.frames
        .concat(this.$state.framesOpenInEditor)
        .filter((frame, index, array) => array.findIndex((f) => f.id == frame.id) === index)

      const intInJson = convertInterpretationToJson(
        this.$state.task,
        allFrames,
        this.$state.sourceDocuments,
      )

      const nTask = new Task()

      intInJson.id = nTask.id
      intInJson.interpretation = nTask.interpretation

      //ones and open in the editor
      const jsonString = JSON.stringify(intInJson)

      //
      const taskInRDF = await convertToRDF(jsonString, false)

      //execute remote function ...
      const resp = await saveTask(taskInRDF)
      if (resp.status === 200) {
        //update notification widget
        alertWidget()
        // retrieve the updated list of tasks
        // context.dispatch('readAvailableTasksInTripleStore')
      } else {
        //dismiss notification
        alertWidget()
      }
    },
  },
})

// export default { store };
