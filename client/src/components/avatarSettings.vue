<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore, type AvatarCrop } from '@/stores/auth'
import { albumBoardName, albumItemKey, fetchPosts } from '@/modules/albums'

const auth = useAuthStore()
const avatar = computed(() => auth.user?.avatar ?? null)

const cropOpen = ref(false)
const cropImageUrl = ref('')
const cropInitial = ref<AvatarCrop | null>(null)
const busy = ref<'adjust' | 'remove' | ''>('')
const error = ref('')

const sourceLabel = computed(() => {
  if (!avatar.value) return ''
  return `${albumBoardName(avatar.value.board)} #${avatar.value.postId}`
})

async function openAdjustCrop() {
  const current = avatar.value
  if (!current || busy.value) return
  busy.value = 'adjust'
  error.value = ''
  try {
    const result = await fetchPosts([{ board: current.board, postId: current.postId }])
    const post = result.posts[albumItemKey({ board: current.board, postId: current.postId })]
    const url = post?.files.sample || post?.files.full || post?.files.preview || ''
    if (!url) {
      error.value = 'That post is no longer available on the board.'
      return
    }
    cropImageUrl.value = url
    cropInitial.value = { x: current.cropX, y: current.cropY, size: current.cropSize }
    cropOpen.value = true
  } catch {
    error.value = 'Could not load that post from the board.'
  } finally {
    busy.value = ''
  }
}

async function removeAvatar() {
  if (!avatar.value || busy.value) return
  busy.value = 'remove'
  error.value = ''
  try {
    await auth.removeAvatar()
  } catch (reason) {
    error.value = (reason as Error).message || 'Could not remove profile picture.'
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div class="avatar-settings">
    <div class="avatar-row">
      <div class="avatar-preview">
        <Avatar />
      </div>
      <div class="avatar-info">
        <p class="avatar-label">Profile picture</p>
        <p v-if="avatar" class="avatar-meta">
          From
          <RouterLink
            class="source-link"
            :to="{ name: 'post', params: { board: avatar.board, id: String(avatar.postId) } }"
          >
            {{ sourceLabel }}
          </RouterLink>
        </p>
        <p v-else class="avatar-meta">
          Open any General or Sensitive post to set one.
        </p>
      </div>
    </div>

    <div class="avatar-actions">
      <template v-if="avatar">
        <button
          type="button"
          class="button button-s"
          :disabled="busy !== ''"
          @click="openAdjustCrop"
        >
          {{ busy === 'adjust' ? 'Loading…' : 'Adjust crop' }}
        </button>
        <button
          type="button"
          class="button button-quiet button-s button-danger"
          :disabled="busy !== ''"
          @click="removeAvatar"
        >
          {{ busy === 'remove' ? 'Removing…' : 'Remove' }}
        </button>
      </template>
      <RouterLink v-else class="button button-s" :to="{ name: 'posts' }">
        Browse posts
      </RouterLink>
    </div>

    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

    <AvatarCropDialog
      v-if="avatar"
      :open="cropOpen"
      :board="avatar.board"
      :post-id="avatar.postId"
      :image-url="cropImageUrl"
      :initial-crop="cropInitial"
      @close="cropOpen = false"
    />
  </div>
</template>

<style scoped>
.avatar-settings {
  display: grid;
  gap: var(--space-3);
}

.avatar-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.avatar-preview {
  width: 3.5rem;
  height: 3.5rem;
  flex: none;
}

.avatar-info {
  min-width: 0;
}

.avatar-label {
  margin: 0;
  font-size: var(--type-control-l);
  font-weight: 700;
}

.avatar-meta {
  margin: 0;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.source-link {
  color: hsl(var(--link));
  text-decoration: none;
}

.source-link:is(:hover, :focus-visible) {
  text-decoration: underline;
}

.avatar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
</style>
