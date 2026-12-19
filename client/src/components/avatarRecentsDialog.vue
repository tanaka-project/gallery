<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { loadActivity } from '@/modules/activity'
import { albumBoardName, albumItemKey, fetchPosts, ratingCodeFromPost } from '@/modules/albums'
import { reduceMotion } from '@/modules/interfaceSettings'
import { mediaReferrer } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'

export interface AvatarCandidate {
  board: string
  postId: number
  thumbUrl: string
  imageUrl: string
  fullUrl: string
}

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  close: []
  pick: [candidate: AvatarCandidate]
}>()

const dialog = ref<HTMLDialogElement>()
const mounted = ref(false)
const closing = ref(false)
const loading = ref(false)
const error = ref('')
const candidates = shallowRef<AvatarCandidate[]>([])

let pressedOutside = false
let closeTimer: ReturnType<typeof setTimeout> | undefined
const staticImageRe = /\.(jpe?g|png)(?:$|\?)/i
const allowedRatings = new Set(['g', 's', 'gs'])

function toCandidate(board: string, post: Post): AvatarCandidate | null {
  if (post.state === 'deleted' || post.state === 'banned') return null
  if (!allowedRatings.has(ratingCodeFromPost(post.rating))) return null
  const sample = post.files.sample && staticImageRe.test(post.files.sample) ? post.files.sample : ''
  const full = post.files.full && staticImageRe.test(post.files.full) ? post.files.full : ''
  const preview = post.files.preview && staticImageRe.test(post.files.preview) ? post.files.preview : ''
  const imageUrl = sample || full || preview
  if (!imageUrl) return null
  return {
    board,
    postId: post.id,
    thumbUrl: post.files.preview || imageUrl,
    imageUrl,
    fullUrl: full
  }
}

async function loadRecents() {
  loading.value = true
  error.value = ''
  try {
    const activity = await loadActivity()
    const items = activity.posts.slice(0, 36).map((p) => ({ board: p.board, postId: p.postId }))
    if (!items.length) {
      candidates.value = []
      return
    }
    const result = await fetchPosts(items)
    const list: AvatarCandidate[] = []
    for (const item of items) {
      const post = result.posts[albumItemKey(item)]
      if (!post) continue
      const candidate = toCandidate(item.board, post)
      if (candidate) list.push(candidate)
    }
    candidates.value = list
  } catch (reason) {
    error.value = (reason as Error).message || 'Could not load recent posts.'
  } finally {
    loading.value = false
  }
}

function choose(candidate: AvatarCandidate) {
  emit('pick', candidate)
  emit('close')
}

function outside(event: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (event.target !== dialog.value || !box) return false
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

function backdropClick(event: MouseEvent) {
  if (pressedOutside && outside(event)) emit('close')
  pressedOutside = false
}

watch(() => props.open, async (isOpen) => {
  if (isOpen) {
    clearTimeout(closeTimer)
    closing.value = false
    mounted.value = true
    await nextTick()
    if (dialog.value && !dialog.value.open) dialog.value.showModal()
    void loadRecents()
  } else {
    if (dialog.value?.open && !reduceMotion()) {
      closing.value = true
      closeTimer = setTimeout(() => {
        closing.value = false
        if (dialog.value?.open) dialog.value.close()
        mounted.value = false
      }, 170)
    } else {
      closing.value = false
      if (dialog.value?.open) dialog.value.close()
      mounted.value = false
    }
  }
}, { immediate: true })

onBeforeUnmount(() => {
  clearTimeout(closeTimer)
})
</script>

<template>
  <dialog
    ref="dialog"
    class="recents-picker popover glass-rim"
    :class="{ 'is-closing': closing }"
    aria-label="Choose from recent posts"
    @cancel.prevent="emit('close')"
    @pointerdown="pressedOutside = outside($event)"
    @click="backdropClick"
  >
    <div v-if="mounted" class="dialog-body">
      <header class="dialog-header">
        <h2 class="dialog-title">Choose from recents</h2>
        <button type="button" class="button button-quiet button-s" @click="emit('close')">Cancel</button>
      </header>

      <p class="picker-note">General and Sensitive static images you’ve viewed recently.</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <div v-if="loading" class="picker-loading" role="status">
        <Loader size="1.4rem" />
        <span>Loading recent posts…</span>
      </div>

      <ul v-else-if="candidates.length" class="picker-grid" data-spotlight aria-label="Recent eligible posts">
        <li v-for="item in candidates" :key="`${item.board}:${item.postId}`">
          <button
            type="button"
            class="picker-tile"
            :aria-label="`Use ${albumBoardName(item.board)} #${item.postId}`"
            @click="choose(item)"
          >
            <img
              :src="item.thumbUrl"
              :referrerpolicy="mediaReferrer(item.thumbUrl)"
              loading="lazy"
              alt=""
            >
          </button>
        </li>
      </ul>

      <div v-else class="picker-empty">
        <p class="picker-note">No eligible recent posts yet. Open any General or Sensitive post and use its Avatar action.</p>
        <RouterLink class="button button-s" :to="{ name: 'posts' }" @click="emit('close')">
          Browse posts
        </RouterLink>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.recents-picker {
  box-sizing: border-box;
  width: min(28rem, calc(100vw - 2 * var(--space-4)));
  max-height: min(36rem, calc(100dvh - 2 * var(--space-5)));
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  overflow: hidden;
  opacity: 0;
  transform: translateY(8px) scale(0.95);
  transition:
    opacity 190ms var(--ease-out-soft),
    transform 230ms var(--ease-out-soft);
}

.recents-picker[open] {
  display: flex;
  flex-direction: column;
  opacity: 1;
  transform: translateY(0) scale(1);
}

@starting-style {
  .recents-picker[open] {
    opacity: 0;
    transform: translateY(8px) scale(0.95);
  }
  .recents-picker[open]::backdrop {
    opacity: 0;
  }
}

.recents-picker.is-closing {
  opacity: 0;
  transform: translateY(6px) scale(0.96);
  transition:
    opacity 150ms ease-in,
    transform 150ms ease-in;
}

.recents-picker::backdrop {
  background: hsl(var(--compl-background) / 62%);
  backdrop-filter: blur(8px);
  opacity: 1;
  transition: opacity 190ms var(--ease-out-soft);
}

.recents-picker.is-closing::backdrop {
  opacity: 0;
  transition: opacity 150ms ease-in;
}

.dialog-body {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  overflow-y: auto;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.dialog-title {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.picker-note {
  margin: 0;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.picker-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-5) 0;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.picker-tile {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: var(--radius-s);
  overflow: hidden;
  background: var(--fill-tonal);
  cursor: default;
  transition: transform 140ms ease, box-shadow 140ms ease;
}

.picker-tile:is(:hover, :focus-visible) {
  transform: scale(1.03);
  box-shadow: 0 0 0 2px hsl(var(--primary-light));
  outline: none;
}

.picker-tile img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.picker-empty {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  padding: var(--space-3) 0;
}

@media (prefers-reduced-motion: reduce) {
  .recents-picker,
  .recents-picker::backdrop,
  .picker-tile {
    transition: none;
  }
  .picker-tile:is(:hover, :focus-visible) {
    transform: none;
  }
}
</style>
