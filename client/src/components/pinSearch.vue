<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { loadActivity, searchKey, setPinned, type SavedSearch } from '@/modules/activity'
import { useAuthStore } from '@/stores/auth'
import { settle } from '@/modules/ignite'
import { announce, ariaKeys, keyLabel, shortcut } from '@/modules/shortcuts'

const props = defineProps<{ search: SavedSearch }>()
const auth = useAuthStore()
const pins = ref<string[]>([])
const ready = ref(false)
const busy = ref(false)
const error = ref('')
const key = computed(() => searchKey(props.search))
const pinned = computed(() => pins.value.includes(key.value))
const button = ref<HTMLButtonElement>()

watch(() => auth.user?.id, async (id, _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  pins.value = []
  ready.value = false
  error.value = ''
  if (id === undefined) return
  try {
    const activity = await loadActivity()
    if (current) pins.value = activity.pinned.map(searchKey)
  } catch {
    // The pin and unpin actions remain available if the initial read fails.
  } finally {
    if (current) ready.value = true
  }
}, { immediate: true })

async function togglePin() {
  const user = auth.user?.id
  const savedKey = key.value
  busy.value = true
  error.value = ''
  try {
    const result = await setPinned(props.search, !pinned.value, auth.csrfToken)
    if (auth.user?.id !== user) return
    pins.value = pins.value.filter((pin) => pin !== savedKey)
    if (result.pinned) {
      pins.value.push(savedKey)
      settle(button.value)
    }
  } catch (reason) {
    if (auth.user?.id === user && key.value === savedKey) {
      error.value = reason instanceof Error ? reason.message : 'Could not update the pinned search.'
    }
  } finally {
    busy.value = false
  }
}

// The p key in the gallery.
defineExpose({
  async toggle() {
    if (busy.value) return
    await togglePin()
    if (!error.value) announce(pinned.value ? 'Search pinned to Home' : 'Search unpinned')
    else announce(error.value)
  }
})
const pinKey = keyLabel(shortcut('grid-pin').keys[0])
</script>

<template>
  <div v-if="auth.isLoggedIn && ready" class="pin-search">
    <button ref="button" type="button" class="button button-small button-block" :aria-pressed="pinned" :disabled="busy" :aria-keyshortcuts="ariaKeys('grid-pin')" :title="`${pinned ? 'Unpin' : 'Pin'} this search (${pinKey})`" @click="togglePin">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z" /></svg>
      {{ pinned ? 'Pinned to Home' : 'Pin this search' }}
    </button>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.pin-search { display: grid; gap: 0.5rem; }
.pin-search svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
