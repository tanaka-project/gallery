<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { ariaKeys } from '@/modules/shortcuts'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import copyImageIcon from '@/assets/gallery/copy-image.svg'
import copyLinkIcon from '@/assets/gallery/copy-link.svg'
import type { ActionId } from '@/modules/postViewer'

const props = defineProps<{
  /** The primary buttons to draw, in order. */
  ids: ActionId[]
  /** Extra hidden actions revealed by the low overflow bar below the grid. */
  overflowIds?: ActionId[]
  preview?: boolean
  postId: number
  boardKey: string
  boardName: string
  syncFavorites: boolean
  canSetAvatar?: boolean
  canSearchImage?: boolean
}>()
defineEmits<{ share: []; 'copy-image': []; 'copy-link': []; 'find-similar': []; 'set-avatar': [] }>()

const route = useRoute()
const auth = useAuthStore()
const expanded = ref(false)
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))

watch(() => `${props.boardKey}:${props.postId}`, () => {
  expanded.value = false
})

function isAvailable(id: ActionId) {
  if (id === 'avatar' && !props.preview) return Boolean(props.canSetAvatar)
  if (id === 'find-similar' && !props.preview) return Boolean(props.canSearchImage)
  return true
}

const primaryIds = computed(() => props.ids.filter(isAvailable))
const extraIds = computed(() => (props.overflowIds ?? []).filter(isAvailable))
const extraSet = computed(() => new Set(extraIds.value))
const shownIds = computed(() => (expanded.value ? [...primaryIds.value, ...extraIds.value] : primaryIds.value))

type AlbumControl = { openPicker: () => Promise<void>; addToIndex: (number: number) => Promise<void> }
type FavoriteControl = { set: (wanted: boolean) => Promise<void> }
// Plain variables set by function refs: the buttons are drawn from a list.
let albumControl: AlbumControl | undefined
let favoriteControl: FavoriteControl | undefined
// Forward shortcuts to visible controls so they retain their local feedback.
defineExpose({
  openPicker: () => albumControl?.openPicker(),
  addToIndex: (number: number) => albumControl?.addToIndex(number),
  setFavorite: (wanted: boolean) => favoriteControl?.set(wanted)
})
</script>

<template>
  <div v-glide-size class="post-actions-wrap">
    <div class="post-actions tile-grid" data-spotlight>
      <template v-for="action in shownIds" :key="action">
        <button v-if="action === 'share'" type="button" class="tile-action" :class="{ 'is-overflow-tile': extraSet.has(action) }" data-tip="Share" data-shortcut="post-link" :aria-keyshortcuts="ariaKeys('post-link')" @click="$emit('share')"><img :src="shareIcon" alt=""> Share</button>
        <template v-else-if="action === 'album'">
          <AddToAlbum
            v-if="auth.user && !preview"
            :ref="(control) => { albumControl = (control ?? undefined) as unknown as AlbumControl | undefined }"
            :key="`${auth.user.id}:${boardKey}:${postId}`"
            :board="boardKey"
            :post-id="postId"
            visual
          />
          <RouterLink v-else :to="signIn" class="tile-action" :class="{ 'is-overflow-tile': extraSet.has(action) }" data-tip="Sign in to add to album" data-shortcut="post-album"><img :src="albumIcon" alt=""> Add to Album</RouterLink>
        </template>
        <div v-else-if="action === 'favorite'" class="favorite-dock" :class="{ 'is-overflow-tile': extraSet.has(action) }">
          <ProfileFavorite
            v-if="auth.user && !preview"
            :ref="(control) => { favoriteControl = (control ?? undefined) as unknown as FavoriteControl | undefined }"
            :key="`favorite:${auth.user.id}:${boardKey}:${postId}`"
            :board="boardKey"
            :post-id="postId"
            :synced="syncFavorites"
            :board-name="boardName"
          />
          <RouterLink v-else :to="signIn" class="tile-action" aria-label="Sign in to favorite" data-tip="Sign in to favorite" data-shortcut="post-favorite">
            <FavoriteStar /><span>Favorite</span>
          </RouterLink>
        </div>
        <button v-else-if="action === 'copy-image'" type="button" class="tile-action" :class="{ 'is-overflow-tile': extraSet.has(action) }" data-tip="Copy image" data-shortcut="post-copy" :aria-keyshortcuts="ariaKeys('post-copy')" @click="$emit('copy-image')"><img :src="copyImageIcon" alt=""> Copy image</button>
        <button v-else-if="action === 'copy-link'" type="button" class="tile-action" :class="{ 'is-overflow-tile': extraSet.has(action) }" @click="$emit('copy-link')"><img :src="copyLinkIcon" alt=""> Copy link</button>
        <button v-else-if="action === 'find-similar'" type="button" class="tile-action" :class="{ 'is-overflow-tile': extraSet.has(action) }" data-tip="Search this image across boards" @click="$emit('find-similar')">
          <Icon name="mode-image-search" thickness="1.8" class="tile-svg" />
          Find similar
        </button>
        <button v-else-if="action === 'avatar'" type="button" class="tile-action" :class="{ 'is-overflow-tile': extraSet.has(action) }" data-tip="Use as profile picture" @click="$emit('set-avatar')">
          <svg class="tile-svg" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="9.5" r="2.75" />
            <path d="M7.2 18.2a5.5 5.5 0 0 1 9.6 0" />
          </svg>
          Avatar
        </button>
      </template>
    </div>

    <button
      v-if="extraIds.length > 0"
      type="button"
      class="button button-quiet actions-overflow"
      :aria-expanded="expanded"
      :aria-label="expanded ? 'Fewer actions' : 'More actions'"
      :data-tip="expanded ? 'Fewer actions' : 'More actions'"
      @click="expanded = !expanded"
    >
      <span v-if="!expanded" class="more-actions-icon" aria-hidden="true" />
      <svg v-else class="overflow-glyph overflow-chevron" viewBox="0 0 24 12" aria-hidden="true">
        <path d="m7 9 5-5 5 5" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
a { color: inherit; }

.post-actions-wrap {
  display: grid;
  gap: var(--space-1);
  margin-block-start: 1.25rem;
}

.post-actions {
  position: relative;
}

/* Nested controls share the row with direct buttons and guest links. Keep
   status messages on their own line below the control. */
.favorite-dock, .post-actions :deep(.profile-favorite), .post-actions :deep(.visual-album) {
  display: grid;
  min-width: 0;
  grid-template-rows: 1fr;
  justify-items: stretch;
}
.post-actions :deep(input), .post-actions :deep(select) { max-width: 100%; }

.tile-svg {
  width: 1.65rem;
  height: 1.65rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Very low quiet bar under the action grid; keeps a 44px touch target via ::before. */
.actions-overflow {
  position: relative;
  width: 100%;
  min-height: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border-radius: var(--radius-s);
  color: hsl(var(--text-muted));
  justify-content: center;
}

.actions-overflow::before {
  content: '';
  position: absolute;
  inset: -0.625rem 0;
}

.actions-overflow:is(:hover, :focus-visible) {
  color: hsl(var(--neutral-light));
}

.overflow-glyph {
  width: 1.35rem;
  height: 0.5rem;
  fill: currentColor;
}

.overflow-chevron {
  height: 0.65rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.1;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.is-overflow-tile {
  animation: overflow-tile-in 200ms var(--ease-out-soft) both;
}

@keyframes overflow-tile-in {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-overflow-tile {
    animation: none;
  }
}
</style>
