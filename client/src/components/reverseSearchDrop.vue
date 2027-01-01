<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { postLink } from '@/modules/boards'
import { isSupportedImageFile, SUPPORTED_IMAGE_ACCEPT, SUPPORTED_IMAGE_TYPES } from '@/modules/imagePrep'
import {
  imageSearchMode,
  parseImageUrl,
  registerReverseSearchHandlers,
  reverseSearchState,
  runReverseSearch,
  runReverseSearchFromUrl
} from '@/modules/reverseSearch'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const uiState = useUiStore()
const fileInput = ref<HTMLInputElement>()
const dragActive = ref(false)
const dragX = ref(0)
const dragY = ref(0)
const hasDragPoint = ref(false)
let dragDepth = 0
let draggingInternal = false
let pendingScopeBoard: string | undefined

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

function navigateToGallery(scopeBoard?: string) {
  if (uiState.isOpen) uiState.close()
  if (route.name !== 'posts') {
    void router.push({ name: 'posts', query: scopeBoard ? { board: scopeBoard } : undefined })
  }
}

onMounted(() => {
  registerReverseSearchHandlers({
    pick: (scopeBoard?: string) => {
      pendingScopeBoard = scopeBoard
      fileInput.value?.click()
    },
    navigate: navigateToGallery,
    openPost: (board: string, postId: number) => {
      void router.push(postLink(board, postId))
    }
  })
})

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) {
    void runReverseSearch(file, { scopeBoard: pendingScopeBoard ?? activeScopeBoard() })
  }
  pendingScopeBoard = undefined
}

function imageFileFromTransfer(transfer: DataTransfer | null | undefined): File | undefined {
  if (!transfer) return
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind === 'file') {
      const file = item.getAsFile()
      if (file && (isSupportedImageFile(file) || !file.type)) return file
    }
  }
  for (const file of Array.from(transfer.files ?? [])) {
    if (isSupportedImageFile(file) || !file.type) return file
  }
}

function imageUrlFromTransfer(transfer: DataTransfer | null | undefined): string | undefined {
  if (!transfer) return
  const html = transfer.getData('text/html')
  if (html) {
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i)
    if (match?.[1]) {
      const parsed = parseImageUrl(match[1].replace(/&amp;/g, '&'))
      if (parsed) return parsed
    }
  }
  const uriList = transfer.getData('text/uri-list')
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      if (!line.trim() || line.startsWith('#')) continue
      const parsed = parseImageUrl(line)
      if (parsed) return parsed
    }
  }
}

type DragKind = 'supported' | 'unsupported-file' | 'ignore'

function classifyDrag(transfer: DataTransfer | null | undefined): DragKind {
  if (!transfer || draggingInternal) return 'ignore'
  const types = Array.from(transfer.types ?? [])
  if (types.includes('Files')) {
    const fileItems = Array.from(transfer.items ?? []).filter((item) => item.kind === 'file')
    if (fileItems.length > 0 && fileItems.every((item) => Boolean(item.type))) {
      const hasSupported = fileItems.some((item) => (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(item.type.toLowerCase()))
      return hasSupported ? 'supported' : 'unsupported-file'
    }
    return 'supported'
  }
  if (types.includes('text/uri-list')) return 'supported'
  return 'ignore'
}

// Global paste: pasting an image anywhere (including into the search field),
// or pasting an image URL outside editable inputs, starts reverse image search.
useEventListener(window, 'paste', (event: ClipboardEvent) => {
  const target = event.target as HTMLElement | null
  if (target?.closest('dialog')) return
  const scopeBoard = reverseSearchState.value.active ? reverseSearchState.value.scopeBoard : activeScopeBoard()

  const file = imageFileFromTransfer(event.clipboardData)
  if (file) {
    const isEditable = target && (target.tagName === 'TEXTAREA' || target.isContentEditable || (target.tagName === 'INPUT' && !target.classList.contains('field-inner')))
    if (isEditable) return
    event.preventDefault()
    void runReverseSearch(file, { scopeBoard })
    return
  }

  // Outside editable fields, pasting a bare http(s) URL starts URL image search immediately.
  // Inside the search field, normal paste lets the URL option appear so Enter or click runs it.
  const isAnyEditable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  if (isAnyEditable) return
  const pastedUrl = parseImageUrl(event.clipboardData?.getData('text/plain') ?? '')
  if (!pastedUrl) return
  event.preventDefault()
  void runReverseSearchFromUrl(pastedUrl, { scopeBoard })
})

// Track internal drags (e.g. dragging a tile or link inside Tanaka) so we don't trigger drop search on them.
useEventListener(window, 'dragstart', () => { draggingInternal = true })
useEventListener(window, 'dragend', () => { draggingInternal = false })

function updateDragPoint(event: DragEvent) {
  if (event.clientX || event.clientY) {
    dragX.value = event.clientX
    dragY.value = event.clientY
    hasDragPoint.value = true
  }
}

// Global drag & drop for image files and images dragged from other browser tabs.
useEventListener(window, 'dragenter', (event: DragEvent) => {
  if (classifyDrag(event.dataTransfer) !== 'supported') return
  dragDepth++
  dragActive.value = true
  updateDragPoint(event)
})

useEventListener(window, 'dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    dragActive.value = false
    hasDragPoint.value = false
  }
})

useEventListener(window, 'dragover', (event: DragEvent) => {
  const kind = classifyDrag(event.dataTransfer)
  if (kind === 'ignore') return
  event.preventDefault()
  if (kind === 'unsupported-file') {
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
    return
  }
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  updateDragPoint(event)
})

useEventListener(window, 'drop', (event: DragEvent) => {
  dragDepth = 0
  dragActive.value = false
  hasDragPoint.value = false
  if (draggingInternal) {
    draggingInternal = false
    return
  }
  const hasFiles = Array.from(event.dataTransfer?.types ?? []).includes('Files')
  if (hasFiles) event.preventDefault()

  const scopeBoard = reverseSearchState.value.active ? reverseSearchState.value.scopeBoard : activeScopeBoard()
  const file = imageFileFromTransfer(event.dataTransfer)
  if (file) {
    event.preventDefault()
    void runReverseSearch(file, { scopeBoard })
    return
  }
  if (hasFiles) return
  const url = imageUrlFromTransfer(event.dataTransfer)
  if (url) {
    event.preventDefault()
    void runReverseSearchFromUrl(url, { scopeBoard })
  }
})
</script>

<template>
  <input
    ref="fileInput"
    type="file"
    :accept="SUPPORTED_IMAGE_ACCEPT"
    class="visually-hidden"
    @change="onFileChange"
  >
  <Teleport to="body">
    <Transition name="rs-drop">
      <div
        v-if="dragActive"
        class="rs-drop-scrim"
        :style="hasDragPoint ? { '--mx': `${dragX}px`, '--my': `${dragY}px` } : undefined"
        aria-hidden="true"
      >
        <div class="rs-drop-glow" />
        <div class="rs-drop-dots" />
        <div class="rs-drop-copy">
          <strong class="grad-type">Drop an image to search</strong>
          <span>{{ modeLabel }}</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.rs-drop-scrim {
  position: fixed;
  inset: 0;
  z-index: var(--z-chrome, 999);
  display: grid;
  place-items: center;
  background: hsl(var(--compl-background) / 62%);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  backdrop-filter: blur(14px) saturate(1.2);
  pointer-events: none;
}

.rs-drop-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle 18rem at var(--mx, 50%) var(--my, 50%),
    hsl(var(--primary-light) / 14%),
    hsl(var(--primary-dark) / 5%) 42%,
    transparent 72%
  );
}

.rs-drop-dots {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(
      circle 15rem at var(--mx, 50%) var(--my, 50%),
      hsl(var(--lux) / 85%),
      hsl(var(--primary-light) / 48%) 42%,
      hsl(var(--neutral-light) / 10%) 76%
    );
  -webkit-mask-image: radial-gradient(#000 1.25px, transparent 1.75px);
  mask-image: radial-gradient(#000 1.25px, transparent 1.75px);
  -webkit-mask-size: 7px 7px;
  mask-size: 7px 7px;
}

.rs-drop-copy {
  position: relative;
  display: grid;
  gap: var(--space-1);
  padding: var(--space-4);
  text-align: center;
}

.rs-drop-copy strong {
  font-size: var(--type-title);
  font-weight: 800;
  letter-spacing: -0.01em;
}

.rs-drop-copy span {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.rs-drop-enter-active,
.rs-drop-leave-active {
  transition: opacity 160ms var(--ease-out-soft, ease);
}

.rs-drop-enter-active .rs-drop-copy,
.rs-drop-leave-active .rs-drop-copy {
  transition: transform 180ms var(--ease-out-soft, ease);
}

.rs-drop-enter-from,
.rs-drop-leave-to {
  opacity: 0;
}

.rs-drop-enter-from .rs-drop-copy,
.rs-drop-leave-to .rs-drop-copy {
  transform: scale(0.97);
}

html.reduce-motion .rs-drop-enter-active,
html.reduce-motion .rs-drop-leave-active,
html.reduce-motion .rs-drop-enter-active .rs-drop-copy,
html.reduce-motion .rs-drop-leave-active .rs-drop-copy {
  transition: none;
}
</style>
