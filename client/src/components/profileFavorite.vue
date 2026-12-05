<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ board: string; postId: number }>()
const auth = useAuthStore()
const favorite = ref<boolean>()
const pending = ref(false)
const error = ref('')
const path = `/profile/favorites/${props.postId}?${new URLSearchParams({ board: props.board })}`

async function update() {
  pending.value = true
  error.value = ''
  try {
    const state = favorite.value === undefined
      ? await tanakaRequest<{ favorite: boolean }>(path)
      : await tanakaRequest<{ favorite: boolean }>(path, 'PUT', { favorite: !favorite.value }, auth.csrfToken)
    favorite.value = state.favorite
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load or update this favorite.'
  } finally {
    pending.value = false
  }
}

onMounted(update)
</script>

<template>
  <div>
    <button type="button" class="visual-action" :disabled="pending" :aria-pressed="favorite" @click="update">
      {{ pending ? 'Loading favorite…' : favorite === undefined ? 'Retry favorite' : favorite ? 'Remove favorite' : 'Favorite' }}
    </button>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
