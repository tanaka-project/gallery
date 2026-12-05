import { defineStore } from 'pinia'

export enum Mode {
  Home,
  Closed,
  Search
}

let lastPanel = Mode.Home
export const useUiStore = defineStore({
  id: 'ui',
  state: () => ({
    mode: Mode.Closed,
    postsRequestVersion: 0
  }),
  getters: {
    isOpen: (state) => state.mode !== Mode.Closed,
    activePanelMode({ mode }) {
      if (mode == Mode.Home || mode == Mode.Search) {
        lastPanel = mode
      }
      return lastPanel
    }
  },
  actions: {
    retryPosts() {
      this.postsRequestVersion++
    },
    close() {
      this.$patch({ mode: Mode.Closed })
    }
  }
})
