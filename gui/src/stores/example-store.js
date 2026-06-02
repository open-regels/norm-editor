import { defineStore, acceptHMRUpdate } from 'pinia'

export const configStore = defineStore('config', {
  state: () => ({}),

  getters: {
    urls: (state) => state.urls
  },

  actions: {
    setUrls(urls) {
      this.urls = urls
    }
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(configStore, import.meta.hot))
}
