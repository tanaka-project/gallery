import { computed } from 'vue'
import { useRoute } from 'vue-router'

// #section/panel/setting also works as a bookmark and survives lazy loading.
export function settingsLink(section: string, panel?: string, setting?: string) {
  return { name: 'profile/preference', hash: '#' + [section, panel, setting].filter(Boolean).join('/') }
}

export function useSettingsPath() {
  const route = useRoute()
  const parts = computed(() => route.hash.split('/'))
  return {
    panel: computed(() => parts.value[1]),
    setting: computed(() => parts.value[2])
  }
}
