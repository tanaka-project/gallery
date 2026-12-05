<script setup lang="ts">
import { onMounted, ref } from 'vue'
import heart from '@/assets/favorite-heart.svg'
import compactHeart from '@/assets/gallery/favorite-compact.svg'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ board: string; postId: number; compact?: boolean; synced?: boolean; boardName?: string }>()
const auth = useAuthStore()
const favorite = ref<boolean>()
const pending = ref(false)
const error = ref('')
const path = `/profile/favorites/${encodeURIComponent(props.board)}/${props.postId}`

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
  <section
    class="profile-favorite"
    :class="{ 'favorite-is-compact': compact }"
    aria-label="Favorite"
    :title="synced ? `Also saved to your ${boardName ?? 'board'} favorites` : undefined"
  >
    <button
      type="button"
      class="favorite-button"
      :disabled="pending"
      :aria-pressed="favorite"
      :aria-label="favorite === undefined ? 'Retry favorite' : favorite ? 'Favorited' : 'Favorite'"
      @click="update"
    >
      <img :src="compact ? compactHeart : heart" alt="">
      <span v-show="!compact">{{ favorite === undefined && !pending ? 'Retry' : favorite ? 'Favorited' : 'Favorite' }}</span>
    </button>
    <p v-if="error && !compact" class="favorite-error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.profile-favorite {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
}

.favorite-button {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-width: 4.65rem;
  min-height: 4.65rem;
  padding: 0.5rem;
  border: 0;
  border-radius: var(--radius-s);
  background: transparent;
  color: hsl(var(--neutral-light));
  font-size: 0.76rem;
  font-weight: 700;
  transition: background-color 150ms;
}

.favorite-button:hover {
  background: hsl(var(--neutral-light) / 7%);
}

.favorite-button[aria-pressed='true'] {
  color: hsl(var(--primary-light));
}

.favorite-button[aria-pressed='true'] img {
  filter: drop-shadow(0 0 0.4rem hsl(var(--primary-dark) / 70%));
}

.favorite-error {
  max-width: 8rem;
  margin: 0;
  color: hsl(var(--primary-text));
  font-size: 0.75rem;
  text-align: center;
}

.favorite-is-compact .favorite-button {
  min-width: 2.75rem;
  min-height: 2.75rem;
  padding: 0;
  border-radius: 50%;
  background: hsl(var(--wine) / 90%);
}

.favorite-is-compact .favorite-button[aria-pressed='true'] {
  background: var(--primary-gradient);
  color: #fff;
}
</style>
