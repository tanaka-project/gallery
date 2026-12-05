<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { loadActivity, searchKey, setPinned, type SavedSearch } from '@/modules/activity'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ search: SavedSearch }>()
const auth = useAuthStore()
const pins = ref<string[]>([])
const ready = ref(false)
const busy = ref(false)
const error = ref('')
const key = computed(() => searchKey(props.search))
const pinned = computed(() => pins.value.includes(key.value))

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
    if (result.pinned) pins.value.push(savedKey)
  } catch (reason) {
    if (auth.user?.id === user && key.value === savedKey) {
      error.value = reason instanceof Error ? reason.message : 'Could not update the pinned search.'
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="auth.isLoggedIn && ready">
    <button type="button" :disabled="busy" @click="togglePin">{{ pinned ? 'Unpin search' : 'Pin search' }}</button>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
