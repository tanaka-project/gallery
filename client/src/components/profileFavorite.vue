<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { isFavorite } from '@/modules/accountMirror'
import { enqueueFavorite } from '@/modules/outbox'
import { syncsFavorites } from '@/modules/boardAccounts'
import { offlineStatus } from '@/modules/offlineStatus'
import { activate } from '@/modules/favoriteMotion'
import { drawVariant } from '@/modules/favoriteMotion/variants'
import { takeReunion } from '@/modules/favoriteMotion/reunion'
import { heartPath } from '@/modules/favoriteMotion/zing'
import { reduceMotion } from '@/modules/interfaceSettings'
import { ignite } from '@/modules/ignite'
import { announce, ariaKeys } from '@/modules/shortcuts'

const props = defineProps<{ board: string; postId: number; compact?: boolean; synced?: boolean; boardName?: string }>()
const favorite = ref<boolean>()
const heart = ref(false)

const error = ref('')
const path = `/profile/favorites/${encodeURIComponent(props.board)}/${props.postId}`
const button = ref<HTMLButtonElement>()

function animateChange(wanted: boolean) {
  const control = button.value
  heart.value = false
  if (!control) return
  if (!wanted || reduceMotion() || !control.offsetWidth) return ignite(control, wanted)
  const name = takeReunion() ? 'Reunion' : drawVariant(!!props.compact)
  heart.value = name === 'ZING!'
  activate(control, name)
}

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
    const saved = enqueueFavorite(props.board, props.postId, wanted, syncsFavorites(props.board))
    // A drawing failure must never change the outcome of an account write.
    try {
      animateChange(wanted)
    } catch (reason) {
      heart.value = false
      console.warn('Favorite animation unavailable', reason)
    }
    await saved
  } catch (reason) {
    favorite.value = before
    heart.value = false
    ignite(button.value, !!before)
    error.value = reason instanceof Error ? reason.message : 'Could not save this favorite.'
    return
  }
}

onMounted(load)
// Two stars can show one post (the floating one on a phone and the one in the actions).
watch(() => isFavorite(props.board, props.postId), (known) => {
  if (known === undefined || known === favorite.value) return
  favorite.value = known
  heart.value = false
  button.value?.querySelector('svg.favorite-star')?.getAnimations({ subtree: true })
    .forEach(animation => animation.cancel())
})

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
      <FavoriteStar :heart="heart ? heartPath : undefined" />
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

.favorite-error {
  max-width: 8rem;
  margin: 0;
  color: hsl(var(--danger));
  font-size: var(--type-meta);
  text-align: center;
}

</style>
