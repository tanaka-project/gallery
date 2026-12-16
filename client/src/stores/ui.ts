import type { MeterShift } from '@/modules/divergence'
import type { SavedSearch } from '@/modules/activity'
import { defineStore } from 'pinia'

export enum Mode {
  Home,
  Closed,
  Search,
  // Desktop only: the account popout under the name in the header.
  Account
}

let lastPanel = Mode.Home
export const useUiStore = defineStore('ui', {
  state: () => ({
    mode: Mode.Closed,
    searchDraft: null as SavedSearch | null,
    historyVersion: 0,
    meterShift: null as MeterShift | null,
    recentsReading: null as string | null,
    postsRequestVersion: 0,
    // Set with a search that starts again from the newest page: the grid drops
    // the search's saved position instead of restoring it, then clears this.
    postsFresh: false,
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
