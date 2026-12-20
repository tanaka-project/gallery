<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useAuthStore, type AvatarCrop } from '@/stores/auth'
import { albumBoardName, albumItemKey, fetchPosts } from '@/modules/albums'
import { announce } from '@/modules/shortcuts'
import PopMenu from '@/components/popMenu.vue'
import type { AvatarCandidate } from '@/components/avatarRecentsDialog.vue'

const auth = useAuthStore()
const avatar = computed(() => auth.user?.avatar ?? null)
const mobile = useMediaQuery('(max-width: 600px)')

const recentsOpen = ref(false)
const cropOpen = ref(false)
const cropTarget = ref<{ board: string; postId: number; imageUrl: string; fullUrl: string; initialCrop: AvatarCrop | null } | null>(null)
const busy = ref<'adjust' | 'remove' | 'name' | ''>('')
const error = ref('')

const editingName = ref(false)
const nameDraft = ref('')
const nameField = ref<HTMLInputElement>()

async function editName() {
  editingName.value = true
  nameDraft.value = auth.user?.name ?? ''
  error.value = ''
  await nextTick()
  nameField.value?.select()
}

function cancelEditName() {
  editingName.value = false
  error.value = ''
}

async function saveName() {
  if (busy.value) return
  const trimmed = nameDraft.value.trim()
  if (!trimmed) {
    error.value = 'Enter a display name.'
    nameField.value?.focus()
    return
  }
  if (trimmed === auth.user?.name) {
    editingName.value = false
    error.value = ''
    return
  }
  busy.value = 'name'
  error.value = ''
  try {
    await auth.updateName(trimmed)
    editingName.value = false
    announce('Display name updated')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not update your display name.'
  } finally {
    busy.value = ''
  }
}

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
        <form v-if="editingName" class="identity-name-form" @submit.prevent="saveName">
          <input ref="nameField" v-model="nameDraft" type="text" aria-label="Display name" autocomplete="name" required
            maxlength="100" :disabled="busy !== ''" @keydown.esc.prevent="cancelEditName">
          <div class="identity-name-actions">
            <button type="button" class="button button-m button-quiet" :disabled="busy !== ''"
              @click="cancelEditName">Cancel</button>
            <button type="submit" class="button button-m" :disabled="busy !== ''">{{ busy === 'name' ? 'Saving…' :
              'Save' }}</button>
          </div>
        </form>
        <div v-else class="identity-text">
          <p class="identity-name">{{ auth.user?.name }}</p>
          <p v-if="avatar" class="identity-meta">
            Avatar from
            <RouterLink class="source-link"
              :to="{ name: 'post', params: { board: avatar.board, id: String(avatar.postId) } }">
              {{ sourceLabel }}
            </RouterLink>
          </p>
          <p v-else class="identity-meta">
            You can pick any General or Sensitive post as your avatar.
          </p>
        </div>
      </div>

      <div v-if="!editingName" class="identity-actions">
        <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="editName">
          Rename
        </button>
        <PopMenu v-if="avatar" label="Avatar" :sheet="mobile" align="end">
          <template #trigger="{ id, open }">
            <button type="button" class="button button-m" aria-haspopup="menu" :aria-expanded="open" :popovertarget="id"
              :disabled="busy !== ''">
              {{ busy === 'adjust' ? 'Loading…' : busy === 'remove' ? 'Removing…' : 'Avatar' }}
              <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </template>
          <p v-if="mobile" class="pop-menu-label list-meta" aria-hidden="true">Avatar</p>
          <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" :disabled="busy !== ''"
            @click="recentsOpen = true">
            Choose from recents
          </button>
          <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" :disabled="busy !== ''"
            @click="openAdjustCrop">
            Adjust crop
          </button>
          <button type="button" class="list-row pop-menu-item danger" role="menuitem" tabindex="-1"
            :disabled="busy !== ''" @click="removeAvatar">
            Remove avatar
          </button>
        </PopMenu>
        <button v-else type="button" class="button button-m" :disabled="busy !== ''" @click="recentsOpen = true">
          Add avatar
        </button>
      </div>
    </div>

    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

    <AvatarRecentsDialog :open="recentsOpen" @close="recentsOpen = false" @pick="onPickRecent" />

    <AvatarCropDialog v-if="cropTarget" :open="cropOpen" :board="cropTarget.board" :post-id="cropTarget.postId"
      :image-url="cropTarget.imageUrl" :full-url="cropTarget.fullUrl" :initial-crop="cropTarget.initialCrop"
      @close="cropOpen = false" />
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
  flex: 1;
}

.identity-name-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
}

.identity-name-form input {
  flex: 1 1 11rem;
  min-width: 0;
}

.identity-name-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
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
