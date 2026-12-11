<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { ariaKeys, titled } from '@/modules/shortcuts'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import heartIcon from '@/assets/favorite-heart.svg'
import compactHeart from '@/assets/gallery/favorite-compact.svg'

defineProps<{
  postId: number
  boardKey: string
  boardName: string
  syncFavorites: boolean
  /** Phone layout before the information is reached: the favorite button floats. */
  compactFavorite: boolean
  zoomed: boolean
}>()
defineEmits<{ share: [] }>()

const route = useRoute()
const auth = useAuthStore()
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
const albumControl = ref<{ openPicker: () => Promise<void>; addToIndex: (number: number) => Promise<void> }>()
const favoriteControl = ref<{ set: (wanted: boolean) => Promise<void> }>()
const favoriteDock = ref<HTMLElement>()
// The page drives these from shortcuts, and animates the dock when it floats.
defineExpose({ albumControl, favoriteControl, favoriteDock })
</script>

<template>
  <div class="post-actions" data-spotlight>
    <button type="button" class="tile-action" :title="titled('Share', 'post-link')" :aria-keyshortcuts="ariaKeys('post-link')" @click="$emit('share')"><img :src="shareIcon" alt=""> Share</button>
    <AddToAlbum
      v-if="auth.user"
      ref="albumControl"
      :key="`${auth.user.id}:${boardKey}:${postId}`"
      :board="boardKey"
      :post-id="postId"
      visual
    />
    <RouterLink v-else :to="signIn" class="tile-action"><img :src="albumIcon" alt=""> Add to Album</RouterLink>
    <div ref="favoriteDock" class="favorite-dock" :class="{ 'favorite-compact': compactFavorite, 'favorite-hidden': compactFavorite && zoomed }">
      <ProfileFavorite
        v-if="auth.user"
        ref="favoriteControl"
        :key="`favorite:${auth.user.id}:${boardKey}:${postId}`"
        :board="boardKey"
        :post-id="postId"
        :compact="compactFavorite"
        :synced="syncFavorites"
        :board-name="boardName"
      />
      <RouterLink v-else :to="signIn" :class="compactFavorite ? 'button glass button-icon' : 'tile-action'" aria-label="Sign in to favorite">
        <img :src="compactFavorite ? compactHeart : heartIcon" alt=""><span v-show="!compactFavorite">Favorite</span>
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.post-actions {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  align-items: start;
  gap: 0.5rem;
  margin-block-start: 1.25rem;
}
.post-actions .tile-action { text-align: center; }
.post-actions :deep(input), .post-actions :deep(select) { max-width: 100%; }
.favorite-dock, .post-actions :deep(.add-to-album) { min-width: 0; }
.favorite-hidden {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
.favorite-compact {
  position: fixed;
  z-index: 980;
  bottom: calc(var(--safe-bottom) + 2.625rem);
  right: max(1.375rem, env(safe-area-inset-right));
}
</style>
