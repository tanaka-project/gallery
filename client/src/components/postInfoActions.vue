<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { ariaKeys, titled } from '@/modules/shortcuts'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import heartIcon from '@/assets/favorite-heart.svg'

defineProps<{
  postId: number
  boardKey: string
  boardName: string
  syncFavorites: boolean
}>()
defineEmits<{ share: [] }>()

const route = useRoute()
const auth = useAuthStore()
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
const albumControl = ref<{ openPicker: () => Promise<void>; addToIndex: (number: number) => Promise<void> }>()
const favoriteControl = ref<{ set: (wanted: boolean) => Promise<void> }>()
// The page drives these from shortcuts.
defineExpose({ albumControl, favoriteControl })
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
    <div class="favorite-dock">
      <ProfileFavorite
        v-if="auth.user"
        ref="favoriteControl"
        :key="`favorite:${auth.user.id}:${boardKey}:${postId}`"
        :board="boardKey"
        :post-id="postId"
        :synced="syncFavorites"
        :board-name="boardName"
      />
      <RouterLink v-else :to="signIn" class="tile-action" aria-label="Sign in to favorite">
        <img :src="heartIcon" alt=""><span>Favorite</span>
      </RouterLink>
    </div>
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
  gap: 0.5rem;
  margin-block-start: 1.25rem;
}
.post-actions .tile-action { text-align: center; }
.post-actions :deep(input), .post-actions :deep(select) { max-width: 100%; }
.favorite-dock, .post-actions :deep(.add-to-album) { min-width: 0; }
</style>
