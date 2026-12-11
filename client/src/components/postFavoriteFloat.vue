<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import compactHeart from '@/assets/gallery/favorite-compact.svg'

defineProps<{ postId: number; boardKey: string; boardName: string; syncFavorites: boolean }>()

const route = useRoute()
const auth = useAuthStore()
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
</script>

<template>
  <div class="favorite-float">
    <ProfileFavorite
      v-if="auth.user"
      :key="`float:${auth.user.id}:${boardKey}:${postId}`"
      :board="boardKey"
      :post-id="postId"
      compact
      :synced="syncFavorites"
      :board-name="boardName"
    />
    <RouterLink v-else :to="signIn" class="button glass button-icon" aria-label="Sign in to favorite">
      <img :src="compactHeart" alt="">
    </RouterLink>
  </div>
</template>

<style scoped>
.favorite-float {
  position: fixed;
  z-index: 980;
  bottom: calc(var(--safe-bottom) + 2.625rem);
  right: max(1.375rem, env(safe-area-inset-right));
}
</style>
