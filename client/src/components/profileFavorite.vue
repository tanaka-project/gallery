<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { isFavorite } from '@/modules/accountMirror'
import { enqueueFavorite } from '@/modules/outbox'
import { syncsFavorites } from '@/modules/boardAccounts'
import { offlineStatus } from '@/modules/offlineStatus'
import { ignite } from '@/modules/ignite'
import { announce, ariaKeys } from '@/modules/shortcuts'

// The Testbooru heart, drawn inline so it can fill with the sunset gradient
// when it turns on (assets/favorite-heart.svg and gallery/favorite-compact.svg).
const heartPath = 'M9.30996 3.98996C5.63783 3.98996 2.65996 6.93724 2.65996 10.5735C2.65996 13.5088 3.82371 20.4753 15.279 27.5177C15.4842 27.6425 15.7198 27.7085 15.96 27.7085C16.2002 27.7085 16.4357 27.6425 16.6409 27.5177C28.0962 20.4753 29.26 13.5088 29.26 10.5735C29.26 6.93724 26.2821 3.98996 22.61 3.98996C18.9378 3.98996 15.96 7.97996 15.96 7.97996C15.96 7.97996 12.9821 3.98996 9.30996 3.98996Z'
const compactHeartPath = 'M5.25 2.25C3.17925 2.25 1.5 3.912 1.5 5.9625C1.5 7.61775 2.15625 11.5463 8.616 15.5175C8.73171 15.5879 8.86455 15.6251 9 15.6251C9.13545 15.6251 9.26829 15.5879 9.384 15.5175C15.8438 11.5463 16.5 7.61775 16.5 5.9625C16.5 3.912 14.8207 2.25 12.75 2.25C10.6793 2.25 9 4.5 9 4.5C9 4.5 7.32075 2.25 5.25 2.25Z'

const props = defineProps<{ board: string; postId: number; compact?: boolean; synced?: boolean; boardName?: string }>()
const favorite = ref<boolean>()
const error = ref('')
const path = `/profile/favorites/${encodeURIComponent(props.board)}/${props.postId}`
const button = ref<HTMLButtonElement>()

// A favorite that was never read: offline, a click sets it, online it reads first.
const label = computed(() => favorite.value === undefined
  ? (offlineStatus.online ? 'Retry' : 'Favorite')
  : favorite.value ? 'Favorited' : 'Favorite')

// The state comes from this device's copy when it has it, otherwise from the server.
async function load() {
  const known = isFavorite(props.board, props.postId)
  if (known !== undefined) {
    favorite.value = known
    return
  }
  if (!offlineStatus.online) return
  error.value = ''
  try {
    favorite.value = (await tanakaRequest<{ favorite: boolean }>(path)).favorite
  } catch (reason) {
    if (!isNetworkFailure(reason)) error.value = reason instanceof Error ? reason.message : 'Could not load this favorite.'
  }
}

// The change shows at once and is saved on this device. It reaches the server
// (and a synced board) when the connection allows, and is never blocked here.
async function toggle() {
  const before = favorite.value ?? isFavorite(props.board, props.postId)
  if (before === undefined && offlineStatus.online) return load()
  const wanted = before === undefined ? true : !before
  error.value = ''
  favorite.value = wanted
  try {
    await enqueueFavorite(props.board, props.postId, wanted, syncsFavorites(props.board))
  } catch (reason) {
    favorite.value = before
    error.value = reason instanceof Error ? reason.message : 'Could not save this favorite.'
    return
  }
  if (before === false && wanted) ignite(button.value)
}

onMounted(load)
// Two hearts can show one post (the floating one on a phone and the one in the actions).
watch(() => isFavorite(props.board, props.postId), (known) => { if (known !== undefined) favorite.value = known })

// f and shift+f set the favorite rather than toggle it, as on Danbooru.
defineExpose({
  async set(wanted: boolean) {
    if (favorite.value === undefined) await load()
    if (favorite.value === undefined) return announce(error.value || 'Could not read this favorite.')
    if (favorite.value === wanted) return announce(wanted ? 'Already a favorite' : 'Not a favorite')
    await toggle()
    announce(error.value || (favorite.value ? 'Favorited' : 'Unfavorited'))
  }
})
</script>

<template>
  <section
    class="profile-favorite"
    :class="{ 'favorite-is-compact': compact }"
    aria-label="Favorite"
  >
    <button
      ref="button"
      type="button"
      class="favorite-button"
      :data-tip="synced ? `${favorite ? 'Unfavorite' : 'Favorite'} · Also saved to your ${boardName ?? 'board'} favorites` : favorite ? 'Unfavorite' : 'Favorite'"
      :data-shortcut="favorite ? 'post-unfavorite' : 'post-favorite'"
      :class="compact ? 'button glass button-icon' : 'tile-action'"
      :aria-pressed="favorite"
      :aria-keyshortcuts="`${ariaKeys('post-favorite')} ${ariaKeys('post-unfavorite')}`"
      :aria-label="favorite === undefined ? `${label} favorite` : favorite ? 'Favorited' : 'Favorite'"
      @click="toggle"
    >
      <svg class="favorite-heart" :viewBox="compact ? '0 0 18 18' : '0 0 31.92 31.92'" aria-hidden="true">
        <path class="heart-fill" :d="compact ? compactHeartPath : heartPath" />
        <path :d="compact ? compactHeartPath : heartPath" fill="none" stroke="currentColor" :stroke-width="compact ? 1.5 : 2.66" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span v-show="!compact">{{ label }}</span>
    </button>
    <p v-if="error && !compact" class="favorite-error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.profile-favorite {
  display: grid;
  justify-items: center;
  gap: var(--space-1);
}

.favorite-heart {
  width: 2rem;
  height: 2rem;
}

.favorite-is-compact .favorite-heart {
  width: 1.15rem;
  height: 1.15rem;
}

.favorite-error {
  max-width: 8rem;
  margin: 0;
  color: hsl(var(--danger));
  font-size: var(--type-meta);
  text-align: center;
}

</style>
