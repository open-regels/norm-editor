<template>
  <router-view />
</template>

<script>
import { alertWidget } from './helpers/alertWidget.js'
import { retrieveDeploymentInformation } from './helpers/utilities.js'

export default {
  name: 'App',
  data: () => ({
    hash: process.env.VERSION,
    repo: process.env.REPOSITORY_URL,
    branch: process.env.BRANCH,
  }),
  mounted() {
    // if there is deployment information, show it
    if (this.repo != null) {
      const message = retrieveDeploymentInformation(this.repo, this.branch, this.hash)
      alertWidget('welcome', message)
    }
  },
}
</script>
