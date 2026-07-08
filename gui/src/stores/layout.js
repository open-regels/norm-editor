import { defineStore, acceptHMRUpdate } from 'pinia'

export const layoutStore = defineStore('layout', {
  state: () => ({
    debugStateVisible: false
  }),
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(layoutStore, import.meta.hot))
}
