<template>
  <div class="column fit">
    <div class="col-auto">
      <NavigationBar :activeView="activeView" @changed="store.activeView = $event" />
    </div>
    <div class="col q-px-sm scroll">
      <component v-if="activeView" :is="activeView.component" />
    </div>
  </div>

  <div>
    <TaskRetrieval />
  </div>
</template>

<script>
import { useRegelStore } from './stores/regel.js'
import { alertWidget } from './helpers/alertWidget.js'
import { retrieveDeploymentInformation } from './helpers/utilities.js'
import TaskRetrieval from './components/TaskRetrieval.vue'
import NavigationBar from './components/NavigationBar.vue'

export default {
  name: 'App',
  components: {
    NavigationBar,
    TaskRetrieval,
  },
  data: () => ({
    store: useRegelStore(),
    hash: process.env.VERSION,
    repo: process.env.REPOSITORY_URL,
    branch: process.env.BRANCH,
  }),
  computed: {
    activeView() {
      return this.store.activeView
    },
  },
  mounted() {
    // if there is deployment information, show it
    if (this.repo != null) {
      const message = retrieveDeploymentInformation(this.repo, this.branch, this.hash)
      alertWidget('welcome', message)
    }
  },
}
</script>
