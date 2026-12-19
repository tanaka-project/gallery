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

export const sections = [
  { hash: '#interface', label: 'Interface', icon: 'preferences-interface' },
  { hash: '#controls', label: 'Controls', icon: 'preferences-controls' },
  { hash: '#viewer', label: 'Post viewer', icon: 'preferences-viewer' },
  { hash: '#content', label: 'Content & filters', icon: 'preferences-content' },
  { hash: '#boards', label: 'Board connections', icon: 'preferences-boards' },
  { hash: '#webhooks', label: 'Webhooks', icon: 'preferences-webhooks' },
  { hash: '#offline', label: 'Data & storage', icon: 'preferences-data' },
  { hash: '#privacy', label: 'Privacy', icon: 'preferences-privacy' },
  { hash: '#account', label: 'Account & security', icon: 'preferences-account' }
]

export function preferenceSection(hash: string) {
  const section = hash.startsWith('#privacy/account/') ? '#account' : hash.split('/')[0]
  return sections.find(item => item.hash === section)
}
