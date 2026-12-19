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
  <div class="account-identity inset">
    <div class="identity-row">
      <div class="identity-main">
        <div class="identity-avatar">
          <Avatar />
        </div>
        <div class="identity-text">
          <p class="identity-name">{{ auth.user?.name }}</p>
          <p v-if="avatar" class="identity-meta">
            Avatar from
            <RouterLink
              class="source-link"
              :to="{ name: 'post', params: { board: avatar.board, id: String(avatar.postId) } }"
            >
              {{ sourceLabel }}
            </RouterLink>
          </p>
          <p v-else class="identity-meta">
            Pick a General or Sensitive post from recents or a post’s actions.
          </p>
        </div>
      </div>

      <div class="identity-actions">
        <button
          type="button"
          class="button button-m"
          :disabled="busy !== ''"
          @click="recentsOpen = true"
        >
          {{ avatar ? 'Change avatar' : 'Choose from recents' }}
        </button>
        <button
          v-if="avatar"
          type="button"
          class="button button-quiet button-m"
          :disabled="busy !== ''"
          @click="openAdjustCrop"
        >
          {{ busy === 'adjust' ? 'Loading…' : 'Adjust crop' }}
        </button>
        <button
          v-if="avatar"
          type="button"
          class="button button-quiet button-m button-danger"
          :disabled="busy !== ''"
          @click="removeAvatar"
        >
          {{ busy === 'remove' ? 'Removing…' : 'Remove' }}
        </button>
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
.account-identity {
  display: grid;
  gap: var(--space-3);
  border-bottom: 1px solid hsl(var(--neutral-light) / 8%);
  margin-block-end: var(--space-2);
}

.identity-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.identity-main {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  flex: 1 1 14rem;
}

.identity-avatar {
  width: 4.25rem;
  height: 4.25rem;
  flex: none;
}

.identity-text {
  min-width: 0;
}

.identity-name {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.identity-meta {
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

.identity-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
</style>
