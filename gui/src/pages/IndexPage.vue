<template>
  <!--
    Copyright 2023 Nederlandse Organisatie voor Toegepast Natuur-
    wetenschappelijk Onderzoek TNO / TNO, Netherlands Organisation for
    applied scientific research

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.
  */
  -->
  <q-stepper
    id="stepper-id"
    v-model="store.step"
    ref="stepper"
    color="primary"
    animated
    flat
    header-nav
  >
    <q-step
      :name="1"
      title="Define a task"
      icon="mdi-head-dots-horizontal-outline"
      :done="store.step > 1"
      done-color="green"
      caption="Step 1"
      class="row justify-center content-center"
      :header-nav="store.step > 1"
    >
      <TaskDefinitionView @update-stepper="updateStepperValue" />
    </q-step>
    <q-step
      :name="2"
      title="Collect sources"
      icon="mdi-bookmark-box-multiple-outline"
      class="row justify-center content-start"
      :done="store.step > 2"
      done-color="green"
      caption="Step 2"
      :header-nav="store.step > 2"
    >
      <SourceCollectionView
        @update-stepper="updateStepperValue"
        @decrease-stepper="decreaseStepperValue"
      />
    </q-step>

    <q-step
      :name="3"
      title="Interpret sources"
      icon="mdi-thought-bubble-outline"
      :done="store.step > 3"
      done-color="green"
      caption="Step 3"
      :header-nav="store.step > 3"
    >
      <InterpretationView
        @update-stepper="updateStepperValue"
        @decrease-stepper="decreaseStepperValue"
      />
      <TestView/>
    </q-step>
    <q-step
      :name="4"
      title="View interpretation"
      icon="mdi-file-tree"
      :done="store.step > 4"
      done-color="green"
      caption="Step 4"
      :header-nav="store.step > 3"
      class="row"
      style="min-height: calc(100vh - 200px)"
    >
      <VisualizationView />
    </q-step>
    <q-step
      :name="5"
      title="Validate interpretations"
      icon="mdi-timeline-check-outline"
      :done="store.step > 5"
      disable
      caption="Step 5"
      :header-nav="store.step > 5"
    >
    </q-step>
    <q-step
      :name="6"
      title="Perform task"
      icon="mdi-playlist-check"
      :done="store.step > 6"
      disable
      caption="Step 6"
      :header-nav="store.step > 6"
    >
    </q-step>
     <!-- adding message slot, thus making the save/load interpretation tasks always accessible  -->
    <template v-slot:message>
      <q-banner class="bg-blue-grey-8 text-white q-px-lg" style="padding-top: 1px; padding-bottom: 1px">
        <load-save-interpretation-banner></load-save-interpretation-banner>
      </q-banner>
    </template>
  </q-stepper>
  <!-- <div ref="loadSaveButtons">
    <load-save-interpretation-banner />
    <LoadSaveIntepretationBanner />
  </div> -->
  <div>
    <task-retrieval />
  </div>
</template>

<style>
.anchorTags {
  color: #ffffff;
}

.anchorTags:hover {
  font-weight: bold;
}
</style>

<script>
import { defineComponent } from 'vue'
import TaskDefinitionView from '../views/TaskDefinitionView.vue'
import SourceCollectionView from '../views/SourceCollectionView.vue'
import InterpretationView from '../views/InterpretationView.vue'
import VisualizationView from '../views/visualization/VisualizationView.vue'
import LoadSaveInterpretationBanner from '../components/LoadSaveIntepretationBanner.vue'
import { alertWidget } from '../helpers/alertWidget.js'
import { retrieveDeploymentInformation } from '../helpers/utilities.js'
import TaskRetrieval from '../components/TaskRetrieval.vue'
import { useRegelStore } from '../stores/regel.js'
import LoadSaveIntepretationBanner from '../components/LoadSaveIntepretationBanner.vue'
import { useConfigStore } from 'src/stores/config'

export default
  {
      name: 'RegelEditor',
      data: () => ({
        store: useRegelStore(),
        config: useConfigStore(),
        hash: process.env.VERSION,
        repo: process.env.REPOSITORY_URL,
        branch: process.env.BRANCH,
      }),
      components: {
        TaskRetrieval,
        LoadSaveInterpretationBanner,
        InterpretationView,
        VisualizationView,
        SourceCollectionView,
        TaskDefinitionView,
      },
      mounted() {
        // if there is deployment information, show it
        if (this.repo != null) {
          const message = retrieveDeploymentInformation(this.repo, this.branch, this.hash)
          alertWidget('welcome', message)
        }
        const store = this.store

        // store.readAvailableSources()
        // store.readAvailableSourcesInTripleStore()
        // store.readAvailableTasksInTripleStore()

        //hack to add load and save buttons next to the stepper buttons in the stepper header
        const stepperHeader = document.getElementsByClassName('q-stepper__header')[0]
        const loadSaveButtons = this.$refs.loadSaveButtons
        stepperHeader.appendChild(loadSaveButtons)

      },
      methods: {
        updateStepperValue() {
          console.log("Updating stepper value, current value:", this.store.step)
          this.$refs.stepper.next()
        },
        decreaseStepperValue() {
          console.log("Decreasing stepper value, current value:", this.store.step)
          this.$refs.stepper.previous()
        },
        setStepTo(step) {
           console.log(`Setting stepper value to ${step}`)
          this.store.step = step
        }
      },
    }
</script>
