<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { ariaKeys } from '@/modules/shortcuts'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import heartIcon from '@/assets/favorite-heart.svg'
import copyImageIcon from '@/assets/gallery/copy-image.svg'
import copyLinkIcon from '@/assets/gallery/copy-link.svg'
import type { ActionId } from '@/modules/postViewer'

defineProps<{
  /** The buttons to draw, in order. */
  ids: ActionId[]
  preview?: boolean
  postId: number
  boardKey: string
  boardName: string
  syncFavorites: boolean
}>()
defineEmits<{ share: []; 'copy-image': []; 'copy-link': [] }>()

const route = useRoute()
const auth = useAuthStore()
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
type AlbumControl = { openPicker: () => Promise<void>; addToIndex: (number: number) => Promise<void> }
type FavoriteControl = { set: (wanted: boolean) => Promise<void> }
// Plain variables set by function refs: the buttons are drawn from a list.
let albumControl: AlbumControl | undefined
let favoriteControl: FavoriteControl | undefined
// The page drives these from shortcuts. A button that is not drawn gives nothing.
defineExpose({
  openAlbumPicker: () => albumControl?.openPicker(),
  addToAlbumIndex: (number: number) => albumControl?.addToIndex(number),
  setFavorite: (wanted: boolean) => favoriteControl?.set(wanted)
})
</script>

<template>
  <div class="post-actions" data-spotlight>
    <template v-for="action in ids" :key="action">
      <button v-if="action === 'share'" type="button" class="tile-action" data-tip="Share" data-shortcut="post-link" :aria-keyshortcuts="ariaKeys('post-link')" @click="$emit('share')"><img :src="shareIcon" alt=""> Share</button>
      <template v-else-if="action === 'album'">
        <AddToAlbum
          v-if="auth.user && !preview"
          :ref="(control) => { albumControl = (control ?? undefined) as unknown as AlbumControl | undefined }"
          :key="`${auth.user.id}:${boardKey}:${postId}`"
          :board="boardKey"
          :post-id="postId"
          visual
        />
        <RouterLink v-else :to="signIn" class="tile-action" data-tip="Sign in to add to album" data-shortcut="post-album"><img :src="albumIcon" alt=""> Add to Album</RouterLink>
      </template>
      <div v-else-if="action === 'favorite'" class="favorite-dock">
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
          <img :src="heartIcon" alt=""><span>Favorite</span>
        </RouterLink>
      </div>
      <button v-else-if="action === 'copy-image'" type="button" class="tile-action" data-tip="Copy image" data-shortcut="post-copy" :aria-keyshortcuts="ariaKeys('post-copy')" @click="$emit('copy-image')"><img :src="copyImageIcon" alt=""> Copy image</button>
      <button v-else-if="action === 'copy-link'" type="button" class="tile-action" @click="$emit('copy-link')"><img :src="copyLinkIcon" alt=""> Copy link</button>
    </template>
  </div>
</template>

<style scoped>
a { color: inherit; }
.post-actions {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  align-items: start;
  gap: var(--space-2);
  margin-block-start: 1.25rem;
}
.post-actions .tile-action { text-align: center; }
.post-actions :deep(input), .post-actions :deep(select) { max-width: 100%; }
.favorite-dock, .post-actions :deep(.add-to-album) { min-width: 0; }
</style>
