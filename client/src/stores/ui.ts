import { defineStore } from 'pinia'

export enum Mode {
  Home,
  Closed,
  Search,
  // Desktop only: the account popout under the name in the header.
  Account
}

let lastPanel = Mode.Home
export const useUiStore = defineStore({
  id: 'ui',
  state: () => ({
    mode: Mode.Closed,
    postsRequestVersion: 0,
    // A zoomed post hides the app's own controls.
    immersive: false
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
