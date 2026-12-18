<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { springEnter } from '@/modules/motion'
import { loosePeek } from '@/modules/postPeekLink'
import { mediaReferrer } from '@/modules/preferences'
import { displayTag } from '@/modules/searchQuery'
import {
  albumBoardName,
  albumItemKey,
  albumPostLink,
  publicPreview,
  ratingCodeLabel,
  type AlbumItem
} from '@/modules/albums'
import type { Post } from '@/modules/safebooru'

const props = defineProps<{
  items: AlbumItem[]
  posts: Record<string, Post>
  mode: 'owner' | 'member'
  busy?: boolean
}>()

const emit = defineEmits<{
  approve: [items: AlbumItem[]]
  reject: [items: AlbumItem[]]
  withdraw: [item: AlbumItem]
  close: []
}>()

const dialog = ref<HTMLDialogElement>()
const inspectIndex = ref<number | null>(null)

const activeItem = computed(() => {
  if (inspectIndex.value === null) return undefined
  return props.items[inspectIndex.value]
})

const activePost = computed(() => {
  const item = activeItem.value
  return item ? props.posts[albumItemKey(item)] : undefined
})

function ratingOf(item: AlbumItem): string {
  const post = props.posts[albumItemKey(item)]
  const raw = post?.rating?.toLowerCase()
  if (raw === 'general' || raw === 'g') return 'g'
  if (raw === 'sensitive' || raw === 's') return 's'
  if (raw === 'questionable' || raw === 'q') return 'q'
  if (raw === 'explicit' || raw === 'e') return 'e'
  if (raw === 'safe') return 'gs'
  return item.rating ?? ''
}

function ratingText(item: AlbumItem): string {
  const code = ratingOf(item)
  if (item.ratingVerified) return ratingCodeLabel(code)
  if (props.mode === 'member') return 'Waiting for rating check'
  return code ? `Unverified (${ratingCodeLabel(code)})` : 'Unverified'
}

function cardImage(item: AlbumItem): string | undefined {
  const post = props.posts[albumItemKey(item)]
  return post ? publicPreview(post, 'medium') : undefined
}

function fullImage(item: AlbumItem): string | undefined {
  const post = props.posts[albumItemKey(item)]
  if (!post || post.active === false) return undefined
  const url = post.files.sample || post.files.full || publicPreview(post, 'medium')
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href
  } catch {
    // Ignore invalid URL.
  }
  return undefined
}

const activeTags = computed(() => {
  const post = activePost.value
  if (!post) return []
  const list = [
    ...(post.tags.artist ?? []),
    ...(post.tags.character ?? []),
    ...(post.tags.copyright ?? []),
    ...(post.tags.general ?? [])
  ]
  return [...new Set(list)].slice(0, 12)
})

async function openInspect(index: number) {
  loosePeek.value?.dismiss()
  inspectIndex.value = index
  await nextTick()
  if (dialog.value && !dialog.value.open) {
    dialog.value.showModal()
    springEnter(dialog.value, () => {})
  }
}

function closeInspect() {
  inspectIndex.value = null
  dialog.value?.close()
}

function step(delta: number) {
  if (inspectIndex.value === null || !props.items.length) return
  inspectIndex.value = (inspectIndex.value + delta + props.items.length) % props.items.length
}

// Keep the review dialog pointing at the next item as decisions shrink the queue.
watch(() => props.items.length, (count) => {
  if (inspectIndex.value === null) return
  if (count === 0) {
    closeInspect()
    return
  }
  if (inspectIndex.value >= count) {
    inspectIndex.value = count - 1
  }
})

function onDialogKeydown(event: KeyboardEvent) {
  if (props.busy || !activeItem.value) return
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    step(-1)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    step(1)
  } else if (props.mode === 'owner' && (event.key === 'a' || event.key === 'A')) {
    event.preventDefault()
    emit('approve', [activeItem.value])
  } else if (props.mode === 'owner' && (event.key === 'r' || event.key === 'R')) {
    event.preventDefault()
    emit('reject', [activeItem.value])
  }
}

let pressedOutside = false
function outside(event: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (event.target !== dialog.value || !box) return false
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}
function backdropClick(event: MouseEvent) {
  if (pressedOutside && outside(event)) closeInspect()
  pressedOutside = false
}
</script>

<template>
  <section class="queue-block card" :aria-label="mode === 'owner' ? 'Posts waiting for approval' : 'Your pending posts'">
    <div class="queue-head">
      <span class="queue-heading">
        {{ mode === 'owner'
          ? `${items.length} ${items.length === 1 ? 'post' : 'posts'} waiting for approval`
          : 'Waiting for owner approval' }}
      </span>
      <div class="queue-head-actions">
        <button
          v-if="items.length"
          type="button"
          class="button button-s"
          :disabled="busy"
          @click="openInspect(0)"
        >
          Inspect
        </button>
        <button
          v-if="mode === 'owner' && items.length > 1"
          type="button"
          class="button button-primary button-s"
          :disabled="busy"
          @click="emit('approve', items)"
        >
          Approve all
        </button>
        <button type="button" class="button button-quiet button-s" @click="emit('close')">Hide</button>
      </div>
    </div>

    <ul class="pending-grid" data-spotlight :aria-label="mode === 'owner' ? 'Pending posts' : 'Your pending posts'">
      <li v-for="(item, index) in items" :key="albumItemKey(item)" class="pending-card">
        <button
          v-post-peek="{ board: item.board, id: item.postId, post: posts[albumItemKey(item)], labelBoard: true }"
          type="button"
          class="pending-preview"
          :aria-label="`Inspect ${albumBoardName(item.board)} post ${item.postId}`"
          @click="openInspect(index)"
        >
          <img
            v-if="cardImage(item)"
            :src="cardImage(item)"
            :referrerpolicy="mediaReferrer(cardImage(item))"
            alt=""
          >
          <span v-else class="pending-placeholder" aria-hidden="true">
            {{ albumBoardName(item.board) }} #{{ item.postId }}
          </span>
        </button>
        <div class="pending-info">
          <span class="pending-meta">
            {{ mode === 'owner' && item.addedByName ? `by ${item.addedByName} · ` : '' }}{{ ratingText(item) }}
          </span>
          <div class="pending-actions">
            <template v-if="mode === 'owner'">
              <button type="button" class="button button-primary button-s" :disabled="busy" @click="emit('approve', [item])">Approve</button>
              <button type="button" class="button button-quiet button-s button-danger" :disabled="busy" @click="emit('reject', [item])">Reject</button>
            </template>
            <button v-else type="button" class="button button-quiet button-s button-danger" :disabled="busy" @click="emit('withdraw', item)">
              Withdraw
            </button>
          </div>
        </div>
      </li>
    </ul>

    <dialog
      ref="dialog"
      class="review-dialog popover glass-rim"
      aria-label="Review pending post"
      @cancel.prevent="closeInspect"
      @keydown="onDialogKeydown"
      @pointerdown="pressedOutside = outside($event)"
      @click="backdropClick"
    >
      <div v-if="activeItem && inspectIndex !== null" class="review-body">
        <header class="review-header">
          <div class="review-nav">
            <button
              v-if="items.length > 1"
              type="button"
              class="button button-quiet button-s"
              aria-label="Previous pending post"
              @click="step(-1)"
            >
              Prev
            </button>
            <span class="review-counter">{{ inspectIndex + 1 }} / {{ items.length }}</span>
            <button
              v-if="items.length > 1"
              type="button"
              class="button button-quiet button-s"
              aria-label="Next pending post"
              @click="step(1)"
            >
              Next
            </button>
          </div>
          <div class="review-header-actions">
            <RouterLink class="button button-quiet button-s" :to="albumPostLink(activeItem)" @click="closeInspect">
              Open post
            </RouterLink>
            <button type="button" class="button button-quiet button-s" @click="closeInspect">Close</button>
          </div>
        </header>

        <div class="review-stage">
          <img
            v-if="fullImage(activeItem)"
            :key="albumItemKey(activeItem)"
            :src="fullImage(activeItem)"
            :referrerpolicy="mediaReferrer(fullImage(activeItem))"
            alt=""
          >
          <span v-else class="pending-placeholder">
            {{ albumBoardName(activeItem.board) }} #{{ activeItem.postId }}
          </span>
        </div>

        <footer class="review-footer">
          <div class="review-details">
            <p class="review-meta">
              <strong>{{ albumBoardName(activeItem.board) }} #{{ activeItem.postId }}</strong>
              <span v-if="mode === 'owner' && activeItem.addedByName"> · by {{ activeItem.addedByName }}</span>
              <span> · {{ ratingText(activeItem) }}</span>
            </p>
            <p v-if="activeTags.length" class="review-tags">
              {{ activeTags.map(displayTag).join(', ') }}
            </p>
          </div>
          <div class="review-decisions">
            <template v-if="mode === 'owner'">
              <button
                type="button"
                class="button button-quiet button-m button-danger"
                :disabled="busy"
                @click="emit('reject', [activeItem])"
              >
                Reject <kbd class="key-inline">R</kbd>
              </button>
              <button
                type="button"
                class="button button-primary button-m"
                :disabled="busy"
                @click="emit('approve', [activeItem])"
              >
                Approve <kbd class="key-inline">A</kbd>
              </button>
            </template>
            <button
              v-else
              type="button"
              class="button button-quiet button-m button-danger"
              :disabled="busy"
              @click="emit('withdraw', activeItem)"
            >
              Withdraw
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.queue-block {
  display: grid;
  gap: var(--space-3);
  margin-block-end: var(--space-4);
  padding: var(--space-3);
}

.queue-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-inline: var(--space-1);
}

.queue-heading {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.queue-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.pending-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 11.5rem), 1fr));
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.pending-card {
  display: grid;
  grid-template-rows: auto 1fr;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: calc(var(--radius-s) + var(--space-2));
  background: var(--fill-track);
}

.pending-preview {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 4 / 5;
  padding: 0;
  border: 0;
  border-radius: var(--radius-s);
  overflow: hidden;
  background: hsl(var(--compl-background) / 45%);
  color: hsl(var(--text-muted));
  cursor: pointer;
}

.pending-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.pending-placeholder {
  padding: var(--space-3);
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  text-align: center;
}

.pending-info {
  display: grid;
  align-content: space-between;
  gap: var(--space-2);
}

.pending-meta {
  overflow: hidden;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pending-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.pending-actions > .button {
  flex: 1 1 auto;
}

/* Large review lightbox */
.review-dialog {
  box-sizing: border-box;
  width: min(56rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  padding: 0;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  overflow: hidden;
}

.review-dialog::backdrop {
  background: hsl(var(--compl-background) / 65%);
  backdrop-filter: blur(8px);
}

.review-body {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: var(--space-3);
  max-height: calc(100dvh - 2rem);
  padding: var(--space-4);
  box-sizing: border-box;
}

.review-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.review-nav, .review-header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.review-counter {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.review-stage {
  display: grid;
  place-items: center;
  min-height: 16rem;
  max-height: 62dvh;
  border-radius: var(--radius-s);
  background: var(--fill-track);
  box-shadow: var(--sunk);
  overflow: hidden;
}

.review-stage img {
  max-width: 100%;
  max-height: 62dvh;
  object-fit: contain;
  display: block;
}

.review-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.review-details {
  display: grid;
  min-width: 0;
  flex: 1 1 18rem;
}

.review-meta, .review-tags {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}

.review-meta strong {
  color: hsl(var(--neutral-light));
}

.review-tags {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-decisions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.key-inline {
  margin-inline-start: var(--space-1);
  opacity: 0.75;
}

@media (max-width: 600px) {
  .review-dialog {
    width: calc(100vw - 1rem);
  }
  .review-body {
    padding: var(--space-3);
  }
  .key-inline {
    display: none;
  }
}
</style>
