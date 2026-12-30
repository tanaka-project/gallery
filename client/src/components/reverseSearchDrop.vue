<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { postLink } from '@/modules/boards'
import {
  imageSearchMode,
  registerReverseSearchHandlers,
  reverseSearchState,
  runReverseSearch
} from '@/modules/reverseSearch'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const uiState = useUiStore()
const fileInput = ref<HTMLInputElement>()
const dragActive = ref(false)
let dragDepth = 0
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
// starts reverse image search directly in the gallery.
useEventListener(window, 'paste', (event: ClipboardEvent) => {
  const file = imageFileFromTransfer(event.clipboardData)
  if (!file) return
  const target = event.target as HTMLElement | null
  if (target?.closest('dialog')) return
  const isEditable = target && (target.tagName === 'TEXTAREA' || target.isContentEditable || (target.tagName === 'INPUT' && !target.classList.contains('field-inner')))
  if (isEditable) return
  event.preventDefault()
  void runReverseSearch(file, { scopeBoard: reverseSearchState.value.active ? reverseSearchState.value.scopeBoard : activeScopeBoard() })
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
  void runReverseSearch(file, { scopeBoard: reverseSearchState.value.active ? reverseSearchState.value.scopeBoard : activeScopeBoard() })
})
</script>

<template>
  <input
    ref="fileInput"
    type="file"
    accept="image/*"
    class="visually-hidden"
    @change="onFileChange"
  >
  <Teleport to="body">
    <div v-if="dragActive" class="rs-drop-scrim" aria-hidden="true">
      <div class="rs-drop-card popover glass-rim">
        <strong>Drop an image to search</strong>
        <span>{{ modeLabel }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.rs-drop-scrim {
  position: fixed;
  inset: 0;
  z-index: var(--z-chrome, 999);
  display: grid;
  place-items: center;
  background: hsl(var(--compl-background) / 55%);
  backdrop-filter: blur(8px);
  pointer-events: none;
}
.rs-drop-card {
  position: relative;
  display: grid;
  gap: var(--space-1);
  padding: var(--space-5) var(--space-6);
  border-radius: var(--radius-m);
  background: hsl(var(--surface) / 86%);
  backdrop-filter: blur(16px);
  box-shadow: var(--popout-shadow, var(--shadow-float));
  color: hsl(var(--neutral-light));
  text-align: center;
}
.rs-drop-card span {
  font-size: var(--type-control-s);
  color: hsl(var(--text-muted));
}
</style>
