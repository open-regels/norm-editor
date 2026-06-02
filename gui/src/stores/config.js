import { defineStore, acceptHMRUpdate } from 'pinia'

export const useConfigStore = defineStore('config', {
  state: () => ({
    config: {}
  }),
  getters: {

    getConfig: (state) => state.config,
  },
  actions: {
    setConfig(config) {
      this.config = config
    }
  }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useConfigStore, import.meta.hot))
}
