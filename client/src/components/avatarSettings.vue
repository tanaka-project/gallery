<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore, type AvatarCrop } from '@/stores/auth'
import { albumBoardName, albumItemKey, fetchPosts } from '@/modules/albums'
import type { AvatarCandidate } from '@/components/avatarRecentsDialog.vue'

const auth = useAuthStore()
const avatar = computed(() => auth.user?.avatar ?? null)

const recentsOpen = ref(false)
const cropOpen = ref(false)
const cropTarget = ref<{ board: string; postId: number; imageUrl: string; fullUrl: string; initialCrop: AvatarCrop | null } | null>(null)
const busy = ref<'adjust' | 'remove' | ''>('')
const error = ref('')

const staticImageRe = /\.(jpe?g|png)(?:$|\?)/i

const sourceLabel = computed(() => {
  if (!avatar.value) return ''
  return `${albumBoardName(avatar.value.board)} #${avatar.value.postId}`
})

function onPickRecent(candidate: AvatarCandidate) {
  const current = avatar.value
  const samePost = current && current.board === candidate.board && current.postId === candidate.postId
  cropTarget.value = {
    board: candidate.board,
    postId: candidate.postId,
    imageUrl: candidate.imageUrl,
    fullUrl: candidate.fullUrl,
    initialCrop: samePost ? { x: current.cropX, y: current.cropY, size: current.cropSize } : null
  }
  cropOpen.value = true
}

async function openAdjustCrop() {
  const current = avatar.value
  if (!current || busy.value) return
  busy.value = 'adjust'
  error.value = ''
  try {
    const result = await fetchPosts([{ board: current.board, postId: current.postId }])
    const post = result.posts[albumItemKey({ board: current.board, postId: current.postId })]
    const sample = post?.files.sample && staticImageRe.test(post.files.sample) ? post.files.sample : ''
    const full = post?.files.full && staticImageRe.test(post.files.full) ? post.files.full : ''
    const preview = post?.files.preview && staticImageRe.test(post.files.preview) ? post.files.preview : ''
    const url = sample || full || preview
    if (!url) {
      error.value = 'That post is no longer available on the board.'
      return
    }
    cropTarget.value = {
      board: current.board,
      postId: current.postId,
      imageUrl: url,
      fullUrl: full,
      initialCrop: { x: current.cropX, y: current.cropY, size: current.cropSize }
    }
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
      <div class="avatar-body">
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
        <p class="avatar-meta">
          You can also pick any General or Sensitive post from its actions menu.
        </p>
        <div class="avatar-actions">
          <button
            type="button"
            class="button button-s"
            :disabled="busy !== ''"
            @click="recentsOpen = true"
          >
            Choose from recents
          </button>
          <button
            v-if="avatar"
            type="button"
            class="button button-quiet button-s"
            :disabled="busy !== ''"
            @click="openAdjustCrop"
          >
            {{ busy === 'adjust' ? 'Loading…' : 'Adjust crop' }}
          </button>
          <button
            v-if="avatar"
            type="button"
            class="button button-quiet button-s button-danger"
            :disabled="busy !== ''"
            @click="removeAvatar"
          >
            {{ busy === 'remove' ? 'Removing…' : 'Remove' }}
          </button>
        </div>
      </div>
    </div>

    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

    <AvatarRecentsDialog
      :open="recentsOpen"
      @close="recentsOpen = false"
      @pick="onPickRecent"
    />

    <AvatarCropDialog
      v-if="cropTarget"
      :open="cropOpen"
      :board="cropTarget.board"
      :post-id="cropTarget.postId"
      :image-url="cropTarget.imageUrl"
      :full-url="cropTarget.fullUrl"
      :initial-crop="cropTarget.initialCrop"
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
  align-items: flex-start;
  gap: var(--space-3);
}

.avatar-preview {
  width: 4.5rem;
  height: 4.5rem;
  flex: none;
}

.avatar-body {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  flex: 1;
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
  margin-block-start: var(--space-1);
}
</style>
