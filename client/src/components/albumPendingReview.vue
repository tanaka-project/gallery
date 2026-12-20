<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { springEnter, springLeave } from '@/modules/motion'
import { loosePeek, vPostPeek } from '@/modules/postPeekLink'
import { mediaReferrer } from '@/modules/preferences'
import { displayTag, type SearchRating } from '@/modules/searchQuery'
import { tagCategories } from '@/modules/tagCategories'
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
let closing = false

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

function ratingIconOf(item: AlbumItem): SearchRating | undefined {
  switch (ratingOf(item)) {
    case 'g':
    case 'gs':
      return 'safe'
    case 's':
      return 'sensitive'
    case 'q':
      return 'questionable'
    case 'e':
      return 'explicit'
    default:
      return undefined
  }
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

const namedTags = computed(() => {
  const tags = activePost.value?.tags
  if (!tags) return []
  return tagCategories
    .filter((category) => category.key !== 'general' && category.key !== 'meta')
    .map((category) => {
      const list = (tags[category.key] ?? []).filter(Boolean)
      return { ...category, shown: list.slice(0, 6), more: Math.max(0, list.length - 6) }
    })
    .filter((group) => group.shown.length)
})

const generalTags = computed(() => {
  const tags = activePost.value?.tags
  if (!tags) return { shown: [] as string[], long: false }
  const placed = new Set(
    tagCategories.filter((category) => category.key !== 'general').flatMap((category) => tags[category.key] ?? [])
  )
  const list = [...new Set([...(tags.general ?? []), ...tags.all.filter((tag) => !placed.has(tag))])].filter(Boolean)
  const shown = list.slice(0, 30)
  return { shown, long: shown.join('  ').length > 160 }
})

async function openInspect(index: number) {
  loosePeek.value?.dismiss()
  closing = false
  inspectIndex.value = index
  await nextTick()
  if (dialog.value && !dialog.value.open) {
    dialog.value.showModal()
    springEnter(dialog.value, () => {})
  }
}

function closeInspect() {
  const element = dialog.value
  if (!element || !element.open) {
    inspectIndex.value = null
    return
  }
  if (closing) return
  closing = true
  springLeave(element, () => {
    closing = false
    element.close()
    inspectIndex.value = null
  })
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
          <div class="pending-meta-row">
            <span class="pending-meta">
              <span v-if="mode === 'owner' && item.addedByName" class="pending-avatar">
                <Avatar :src="item.addedByAvatar ?? null" :name="item.addedByName" />
              </span>
              <span class="pending-meta-text">{{ mode === 'owner' && item.addedByName ? item.addedByName : `#${item.postId}` }}</span>
            </span>
            <span
              v-if="ratingIconOf(item)"
              class="pending-rating"
              :class="[`rating-${ratingIconOf(item)}`, { 'is-unverified': !item.ratingVerified }]"
              :data-tip="ratingText(item)"
              :aria-label="ratingText(item)"
            >
              <Icon :name="`rating-${ratingIconOf(item)}`" size="1rem" />
            </span>
          </div>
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
          <div class="review-head-left">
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
            <p class="review-meta">
              <strong>{{ albumBoardName(activeItem.board) }} #{{ activeItem.postId }}</strong>
              <span v-if="mode === 'owner' && activeItem.addedByName" class="review-author">
                ·
                <span class="review-avatar"><Avatar :src="activeItem.addedByAvatar ?? null" :name="activeItem.addedByName" /></span>
                {{ activeItem.addedByName }}
              </span>
              <span> · {{ ratingText(activeItem) }}</span>
            </p>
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
            class="review-image"
            :src="fullImage(activeItem)"
            :referrerpolicy="mediaReferrer(fullImage(activeItem))"
            alt=""
          >
          <span v-else class="pending-placeholder">
            {{ albumBoardName(activeItem.board) }} #{{ activeItem.postId }}
          </span>
        </div>

        <footer class="review-footer">
          <div v-if="namedTags.length || generalTags.shown.length" class="review-tags-block">
            <dl v-if="namedTags.length" class="review-named">
              <template v-for="group in namedTags" :key="group.key">
                <dt class="visually-hidden">{{ group.label }}</dt>
                <dd>
                  <span v-for="tag in group.shown" :key="tag" :class="`tag-${group.key}`">{{ displayTag(tag) }}</span>
                  <span v-if="group.more" class="review-more">+{{ group.more }}</span>
                </dd>
              </template>
            </dl>
            <p v-if="generalTags.shown.length" class="review-general" :class="{ 'is-long': generalTags.long }">
              <span v-for="tag in generalTags.shown" :key="tag">{{ displayTag(tag) }}</span>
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
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: var(--radius-s);
  overflow: hidden;
  background: hsl(var(--compl-background) / 45%);
  color: hsl(var(--text-muted));
  cursor: default;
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

.pending-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
  padding-inline: var(--space-1);
}

.pending-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  overflow: hidden;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.pending-rating {
  position: relative;
  flex: none;
  display: inline-grid;
  place-items: center;
  color: hsl(var(--tint));
}

.rating-safe { --tint: var(--rating-safe); }
.rating-sensitive { --tint: var(--rating-sensitive); }
.rating-questionable { --tint: var(--rating-questionable); }
.rating-explicit { --tint: var(--rating-explicit); }

.pending-rating.is-unverified::after {
  content: '';
  position: absolute;
  top: -0.1rem;
  right: -0.15rem;
  width: 0.4rem;
  height: 0.4rem;
  border-radius: 50%;
  background: hsl(var(--primary-light));
  box-shadow: 0 0 0 1.5px hsl(var(--compl-background));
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
  background: hsl(var(--compl-background) / 55%);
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
  gap: var(--space-2) var(--space-3);
}

.review-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  min-width: 0;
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

.review-meta {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}

.review-meta strong {
  color: hsl(var(--neutral-light));
}

.review-stage {
  display: grid;
  place-items: center;
  min-height: 14rem;
  max-height: 60dvh;
  overflow: hidden;
}

.review-image {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 60dvh;
  border-radius: var(--radius-s);
}

.review-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
}

.review-tags-block {
  display: grid;
  gap: var(--space-1);
  flex: 1 1 20rem;
  min-width: 0;
  font-size: var(--type-meta);
  line-height: 1.4;
}

.review-named {
  display: grid;
  margin: 0;
  font-weight: 700;
}

.review-named dd {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
  margin: 0;
}

.review-more {
  color: hsl(var(--text-muted));
  font-weight: 600;
}

.review-general {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
  max-height: calc(1.4em * 3);
  margin: 0;
  overflow: hidden;
  color: hsl(var(--neutral-light) / 78%);
}

.review-general.is-long {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.4em), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 1.4em), transparent);
}

.review-decisions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-inline-start: auto;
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
.pending-avatar {
  width: 1.25rem;
  height: 1.25rem;
  flex: none;
}

.pending-meta-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  vertical-align: middle;
}

.review-avatar {
  width: 1.25rem;
  height: 1.25rem;
  flex: none;
}

</style>
