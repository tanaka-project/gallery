<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { boardLabel, postLink } from '@/modules/boards'
import { springEnter } from '@/modules/motion'
import { offlineStatus } from '@/modules/offlineStatus'
import { shownBlurredRatings } from '@/modules/preferences'
import {
  closeReverseSearch,
  expandVisualSearch,
  imageSearchMode,
  reverseSearchState,
  runReverseSearch,
  type BoardMatch
} from '@/modules/reverseSearch'
import { settingsLink } from '@/modules/settingsNavigation'
import { Fidelity } from '@/types/common'

const route = useRoute()
const router = useRouter()
const dialog = ref<HTMLDialogElement>()
const fileInput = ref<HTMLInputElement>()
const dragActive = ref(false)
const clipboardError = ref('')
let dragDepth = 0

const state = computed(() => reverseSearchState.value)
const modeLabel = computed(() => {
  switch (imageSearchMode.value) {
    case 'hash': return 'Exact hash (MD5)'
    case 'saucenao': return 'Hash + Danbooru IQDB + SauceNAO'
    default: return 'Hash + Danbooru IQDB'
  }
})

function activeScopeBoard(): string | undefined {
  if (route.name === 'posts' && typeof route.query.board === 'string' && route.query.board && route.query.board !== 'all') {
    return route.query.board
  }
  return undefined
}

watch(() => state.value.open, (open) => {
  const el = dialog.value
  if (!el) return
  if (open && !el.open) {
    clipboardError.value = ''
    el.showModal()
    springEnter(el, () => {})
  } else if (!open && el.open) {
    el.close()
  }
})

function handleClose() {
  if (state.value.open) closeReverseSearch()
}

function pickFile() {
  clipboardError.value = ''
  fileInput.value?.click()
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void runReverseSearch(file, { scopeBoard: state.value.scopeBoard ?? activeScopeBoard() })
}

async function pasteFromClipboard() {
  clipboardError.value = ''
  if (!navigator.clipboard?.read) {
    clipboardError.value = 'Your browser does not allow reading clipboard images from a button. Try Ctrl/⌘+V or choose a file.'
    return
  }
  try {
    const items = await navigator.clipboard.read()
    for (const item of items) {
      const imageType = item.types.find((type) => type.startsWith('image/'))
      if (imageType) {
        const blob = await item.getType(imageType)
        void runReverseSearch(blob, { scopeBoard: state.value.scopeBoard ?? activeScopeBoard() })
        return
      }
    }
    clipboardError.value = 'No image found in the clipboard.'
  } catch {
    clipboardError.value = 'Could not read the clipboard. Try Ctrl/⌘+V or choose a file.'
  }
}

function imageFileFromTransfer(transfer: DataTransfer | null | undefined): File | undefined {
  if (!transfer) return
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  for (const file of Array.from(transfer.files ?? [])) {
    if (file.type.startsWith('image/')) return file
  }
}

// Global paste: pasting an image anywhere (including into the search field)
// starts reverse image search without interfering with normal text paste.
useEventListener(window, 'paste', (event: ClipboardEvent) => {
  const file = imageFileFromTransfer(event.clipboardData)
  if (!file) return
  const target = event.target as HTMLElement | null
  const inOtherDialog = target?.closest('dialog') && target.closest('dialog') !== dialog.value
  if (inOtherDialog) return
  // If focused in an unrelated text field (e.g. comment composer or settings), let normal paste happen.
  const isEditable = target && (target.tagName === 'TEXTAREA' || target.isContentEditable || (target.tagName === 'INPUT' && !target.classList.contains('field-inner')))
  if (isEditable) return
  event.preventDefault()
  void runReverseSearch(file, { scopeBoard: state.value.open ? state.value.scopeBoard : activeScopeBoard() })
})

// Global drag & drop for image files.
useEventListener(window, 'dragenter', (event: DragEvent) => {
  if (!event.dataTransfer?.types?.includes('Files')) return
  dragDepth++
  dragActive.value = true
})

useEventListener(window, 'dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dragActive.value = false
})

useEventListener(window, 'dragover', (event: DragEvent) => {
  if (event.dataTransfer?.types?.includes('Files')) event.preventDefault()
})

useEventListener(window, 'drop', (event: DragEvent) => {
  dragDepth = 0
  dragActive.value = false
  const file = imageFileFromTransfer(event.dataTransfer)
  if (!file) return
  event.preventDefault()
  void runReverseSearch(file, { scopeBoard: state.value.open ? state.value.scopeBoard : activeScopeBoard() })
})

function openMatch(match: BoardMatch) {
  closeReverseSearch()
  void router.push(postLink(match.board, match.postId))
}

function openSettings() {
  closeReverseSearch()
  void router.push(settingsLink('content'))
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
</script>

<template>
  <Teleport to="body">
    <div v-if="dragActive" class="rs-drop-scrim" aria-hidden="true">
      <div class="rs-drop-card">
        <strong>Drop an image to search</strong>
        <span>{{ modeLabel }}</span>
      </div>
    </div>
  </Teleport>

  <dialog
    ref="dialog"
    class="rs-dialog"
    aria-labelledby="rs-title"
    @close="handleClose"
    @click="event => event.target === dialog && closeReverseSearch()"
  >
    <div class="rs-shell">
      <header class="rs-header">
        <div>
          <h2 id="rs-title" class="rs-title">Image search</h2>
          <p class="rs-scope">
            {{ state.scopeBoard ? boardLabel(state.scopeBoard) : 'Global' }} · {{ modeLabel }}
          </p>
        </div>
        <div class="rs-header-actions">
          <button type="button" class="button button-quiet button-s" @click="openSettings">Settings</button>
          <button type="button" class="button button-quiet button-s" aria-label="Close" @click="closeReverseSearch">Close</button>
        </div>
      </header>

      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        class="visually-hidden"
        @change="onFileChange"
      >

      <div v-if="!state.image" class="rs-picker">
        <p v-if="!offlineStatus.online" class="rs-error">Image search needs an internet connection.</p>
        <p v-else-if="state.error" class="rs-error">{{ state.error }}</p>
        <p v-else-if="clipboardError" class="rs-error">{{ clipboardError }}</p>

        <div class="rs-picker-box">
          <p class="rs-picker-prompt">Paste an image (Ctrl/⌘+V), drop a file anywhere, or pick one below.</p>
          <div class="rs-picker-actions">
            <button type="button" class="button button-primary button-m" :disabled="!offlineStatus.online" @click="pickFile">
              Choose image
            </button>
            <button type="button" class="button button-tonal button-m" :disabled="!offlineStatus.online" @click="pasteFromClipboard">
              Paste from clipboard
            </button>
          </div>
        </div>
      </div>

      <div v-else class="rs-body">
        <div class="rs-query">
          <img :src="state.image.previewUrl" :alt="state.image.name" class="rs-preview">
          <div class="rs-query-meta">
            <strong class="rs-query-name">{{ state.image.name }}</strong>
            <span class="rs-query-dims">{{ state.image.width }} × {{ state.image.height }} · {{ formatSize(state.image.originalSize) }}</span>
            <div class="rs-engines">
              <span
                v-for="engine in state.engines"
                :key="engine.id"
                class="rs-engine"
                :class="`is-${engine.state}`"
              >
                <span class="rs-engine-name">{{ engine.label }}</span>
                <span v-if="engine.note" class="rs-engine-note">{{ engine.note }}</span>
              </span>
            </div>
            <div class="rs-query-actions">
              <button type="button" class="button button-quiet button-s" @click="pickFile">Another image</button>
              <button v-if="state.canExpandVisual && !state.busy" type="button" class="button button-tonal button-s" @click="expandVisualSearch">
                Search visually too
              </button>
            </div>
          </div>
        </div>

        <p v-if="state.error" class="rs-error">{{ state.error }}</p>

        <section v-if="state.boardMatches.length" class="rs-section">
          <h3 class="rs-section-title">On boards</h3>
          <ul class="rs-grid">
            <li v-for="match in state.boardMatches" :key="`${match.board}:${match.postId}`" class="rs-card">
              <div v-if="match.post" class="rs-card-media">
                <Post
                  :data="match.post"
                  :crop="true"
                  :fidelity="Fidelity.Preview"
                  :censor="{ ratings: shownBlurredRatings }"
                  :to="postLink(match.board, match.postId)"
                  :navigate="() => openMatch(match)"
                />
              </div>
              <RouterLink
                v-else
                class="rs-card-fallback"
                :to="postLink(match.board, match.postId)"
                @click="closeReverseSearch"
              >
                #{{ match.postId }}
              </RouterLink>
              <div class="rs-card-foot">
                <RouterLink
                  class="rs-card-link"
                  :to="postLink(match.board, match.postId)"
                  @click="closeReverseSearch"
                >
                  <strong>{{ boardLabel(match.board) }}</strong>
                  <span>#{{ match.postId }}</span>
                </RouterLink>
                <span class="rs-card-meta">
                  <span>{{ match.similarity }}%</span>
                  <span v-if="match.post?.dimensions.width && match.post?.dimensions.height">
                    · {{ match.post.dimensions.width }}×{{ match.post.dimensions.height }}
                  </span>
                </span>
              </div>
            </li>
          </ul>
        </section>

        <section v-if="state.externalMatches.length" class="rs-section">
          <h3 class="rs-section-title">Other sources</h3>
          <ul class="rs-external-list">
            <li v-for="(item, idx) in state.externalMatches" :key="`${item.url}-${idx}`" class="rs-external-row">
              <a :href="item.url" target="_blank" rel="noopener noreferrer" class="rs-external-link">
                <span class="rs-external-main">
                  <strong>{{ item.sourceName }}</strong>
                  <span v-if="item.title">{{ item.title }}</span>
                  <span v-if="item.author" class="rs-external-author">by {{ item.author }}</span>
                </span>
                <span class="rs-external-sim">{{ item.similarity }}%</span>
              </a>
            </li>
          </ul>
        </section>

        <div v-if="!state.busy && !state.boardMatches.length && !state.externalMatches.length" class="rs-empty">
          <p>No matches found with the enabled engines.</p>
          <p class="rs-empty-links">
            Try manually on
            <a href="https://saucenao.com/" target="_blank" rel="noopener noreferrer">SauceNAO</a>,
            <a href="https://iqdb.org/" target="_blank" rel="noopener noreferrer">IQDB</a>, or
            <a href="https://ascii2d.net/" target="_blank" rel="noopener noreferrer">Ascii2D</a>.
          </p>
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.rs-drop-scrim {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  background: hsl(var(--surface-base) / 72%);
  backdrop-filter: blur(8px);
  pointer-events: none;
}
.rs-drop-card {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-5) var(--space-6);
  border-radius: var(--radius-l);
  border: 2px dashed hsl(var(--primary-light));
  background: hsl(var(--surface-raised));
  text-align: center;
}
.rs-drop-card span {
  font-size: var(--type-control-s);
  color: hsl(var(--text-muted));
}

.rs-dialog {
  width: min(46rem, calc(100vw - 2rem));
  max-height: min(85dvh, 52rem);
  margin: auto;
  padding: 0;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-l);
  background: hsl(var(--surface-raised));
  color: hsl(var(--text));
  box-shadow: var(--shadow-dialog, 0 24px 64px hsl(0 0% 0% / 45%));
  overflow: hidden;
}
.rs-dialog::backdrop {
  background: hsl(0 0% 0% / 55%);
  backdrop-filter: blur(4px);
}
.rs-shell {
  display: flex;
  flex-direction: column;
  max-height: inherit;
}
.rs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--border-subtle);
}
.rs-title {
  margin: 0;
  font-size: 1.1rem;
}
.rs-scope {
  margin: 0.15rem 0 0;
  font-size: var(--type-control-s);
  color: hsl(var(--text-muted));
}
.rs-header-actions {
  display: flex;
  gap: var(--space-1);
}

.rs-picker,
.rs-body {
  padding: var(--space-4) var(--space-5) var(--space-5);
  overflow-y: auto;
  display: grid;
  gap: var(--space-4);
}
.rs-picker-box {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-5);
  border-radius: var(--radius-m);
  border: 1px dashed var(--border-subtle);
  background: var(--fill-tonal);
  text-align: center;
}
.rs-picker-prompt {
  margin: 0;
  color: hsl(var(--text-muted));
}
.rs-picker-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
}

.rs-query {
  display: flex;
  gap: var(--space-4);
  align-items: flex-start;
}
.rs-preview {
  width: 6.5rem;
  height: 6.5rem;
  object-fit: cover;
  border-radius: var(--radius-m);
  background: var(--fill-tonal);
  flex: none;
}
.rs-query-meta {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  flex: 1;
}
.rs-query-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rs-query-dims {
  font-size: var(--type-control-s);
  color: hsl(var(--text-muted));
}
.rs-engines {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-1);
}
.rs-engine {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  font-size: var(--type-control-xs, 0.78rem);
  background: var(--fill-tonal);
}
.rs-engine.is-pending { opacity: 0.75; }
.rs-engine.is-error { background: var(--fill-tint); color: hsl(var(--link)); }
.rs-engine-note { color: hsl(var(--text-muted)); }
.rs-engine.is-error .rs-engine-note { color: inherit; }
.rs-query-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

.rs-error {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  background: var(--fill-tint);
  color: hsl(var(--link));
  font-size: var(--type-control-s);
}

.rs-section {
  display: grid;
  gap: var(--space-2);
}
.rs-section-title {
  margin: 0;
  font-size: var(--type-control-s);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: hsl(var(--text-muted));
}
.rs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.rs-card {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2);
  border-radius: var(--radius-m);
  background: var(--fill-tonal);
}
.rs-card-media {
  aspect-ratio: 1;
  border-radius: calc(var(--radius-m) - var(--space-2));
  overflow: hidden;
}
.rs-card-media :deep(.picture),
.rs-card-media :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.rs-card-fallback {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: hsl(var(--surface-base));
  color: hsl(var(--text-muted));
  text-decoration: none;
  font-weight: 700;
}
.rs-card-foot {
  display: grid;
  gap: 0.1rem;
  font-size: var(--type-control-s);
}
.rs-card-link {
  display: flex;
  gap: 0.35rem;
  color: inherit;
  text-decoration: none;
}
.rs-card-link:hover { text-decoration: underline; }
.rs-card-meta {
  font-size: var(--type-control-xs, 0.78rem);
  color: hsl(var(--text-muted));
}

.rs-external-list {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.rs-external-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  background: var(--fill-tonal);
  color: inherit;
  text-decoration: none;
}
.rs-external-link:hover { filter: brightness(1.06); }
.rs-external-main {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  min-width: 0;
}
.rs-external-author,
.rs-external-sim {
  color: hsl(var(--text-muted));
  font-size: var(--type-control-s);
}

.rs-empty {
  text-align: center;
  color: hsl(var(--text-muted));
  padding: var(--space-3) 0;
}
.rs-empty p { margin: 0.25rem 0; }

@media (max-width: 600px) {
  .rs-query { flex-direction: column; }
  .rs-preview { width: 5rem; height: 5rem; }
}
</style>
