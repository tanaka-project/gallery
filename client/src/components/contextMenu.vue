<script lang="ts">
// At most one context menu is open at a time across the page.
let activeContextMenuClose: (() => void) | undefined
</script>

<script setup lang="ts">
import { nextTick, onUnmounted, ref } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { bounds } from '@/modules/floatingCard'
import { noMotion, reduceMotion } from '@/modules/interfaceSettings'
import { easeInQuad, easeOutExpo, springEnter, springLeave, stopMotion } from '@/modules/motion'

const props = withDefaults(defineProps<{
  /** Accessible name for the menu. */
  label: string
  /** Force bottom sheet mode (otherwise automatic on narrow viewports). */
  sheet?: boolean
}>(), { sheet: false })

const emit = defineEmits<{ close: [] }>()

const compact = useMediaQuery('(max-width: 600px)')
const open = ref(false)
const useSheet = ref(false)
const anchor = ref({ x: 0, y: 0 })
const returnFocusTo = ref<HTMLElement>()
const teleportTo = ref<HTMLElement | string>('body')

const scrimEl = ref<HTMLElement>()
const menuEl = ref<HTMLElement>()

function syncHost(source?: Element | null) {
  const modal = source?.closest<HTMLDialogElement>('dialog[open]')
  teleportTo.value = modal && modal.isConnected ? modal : 'body'
}

function close() {
  if (!open.value) return
  if (activeContextMenuClose === close) activeContextMenuClose = undefined
  const active = document.activeElement
  const focusInside = active instanceof Element && Boolean(menuEl.value?.contains(active))
  const target = returnFocusTo.value
  open.value = false
  emit('close')
  if (focusInside && target?.isConnected) target.focus({ preventScroll: true })
}

/** Opens the context menu at a mouse event or explicit viewport point.
 *  Returns false when Shift+right-click is allowed to fall through to the browser menu. */
function openAt(source: MouseEvent | { x: number; y: number; anchor?: Element | null; touch?: boolean }) {
  if (source instanceof MouseEvent) {
    if (source.shiftKey) return false
    source.preventDefault()
    source.stopPropagation()
    anchor.value = { x: source.clientX, y: source.clientY }
    useSheet.value = props.sheet || compact.value
    const el = source.currentTarget instanceof Element ? source.currentTarget : source.target instanceof Element ? source.target : null
    returnFocusTo.value = el instanceof HTMLElement ? el : undefined
    syncHost(el)
  } else {
    anchor.value = { x: source.x, y: source.y }
    useSheet.value = Boolean(source.touch || props.sheet || compact.value)
    returnFocusTo.value = source.anchor instanceof HTMLElement ? source.anchor : undefined
    syncHost(source.anchor)
  }
  if (activeContextMenuClose && activeContextMenuClose !== close) activeContextMenuClose()
  activeContextMenuClose = close
  if (open.value) {
    // Already open: reposition cleanly to the new cursor coordinates.
    void nextTick(() => {
      if (menuEl.value) place(menuEl.value)
    })
    return true
  }
  open.value = true
  return true
}

function place(element: HTMLElement) {
  if (useSheet.value) {
    element.style.left = ''
    element.style.top = ''
    element.style.maxHeight = ''
    element.style.transformOrigin = ''
    return
  }
  const area = bounds()
  element.style.maxHeight = ''
  const width = element.offsetWidth
  const height = element.offsetHeight
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), v))
  const flipX = anchor.value.x + width > area.right && anchor.value.x - width >= area.left
  const flipY = anchor.value.y + height > area.bottom && anchor.value.y - height >= area.top
  const x = clamp(flipX ? anchor.value.x - width : anchor.value.x, area.left, area.right - width)
  const y = clamp(flipY ? anchor.value.y - height : anchor.value.y, area.top, area.bottom - height)
  element.style.left = `${Math.round(x)}px`
  element.style.top = `${Math.round(y)}px`
  element.style.maxHeight = `${Math.round(Math.max(160, area.bottom - y))}px`
  element.style.transformOrigin = `${flipX ? width : 0}px ${flipY ? height : 0}px`
}

function enterScrim(el: Element, done: () => void) {
  const element = el as HTMLElement
  if (!element.matches(':popover-open')) element.showPopover?.()
  if (menuEl.value?.matches(':popover-open')) {
    menuEl.value.hidePopover?.()
    menuEl.value.showPopover?.()
  }
  if (noMotion() || !useSheet.value) return done()
  element.animate({ opacity: [0, 1] }, { duration: 200, easing: easeOutExpo }).finished.then(done, done)
}

function leaveScrim(el: Element, done: () => void) {
  const element = el as HTMLElement
  if (noMotion() || !useSheet.value) return done()
  element.animate({ opacity: [1, 0] }, { duration: 150, easing: easeInQuad, fill: 'forwards' }).finished.then(done, done)
}

function enterMenu(el: Element, done: () => void) {
  const element = el as HTMLElement
  if (!element.matches(':popover-open')) element.showPopover?.()
  place(element)
  stopMotion(element)
  if (noMotion()) return done()
  if (useSheet.value) {
    const keyframes: PropertyIndexedKeyframes = reduceMotion()
      ? { opacity: [0, 1] }
      : { opacity: [0, 1], translate: ['0 28%', '0 0'] }
    element.animate(keyframes, { duration: reduceMotion() ? 140 : 280, easing: easeOutExpo }).finished.then(done, done)
    return
  }
  springEnter(element, done)
}

function leaveMenu(el: Element, done: () => void) {
  const element = el as HTMLElement
  element.getAnimations().forEach((animation) => animation.cancel())
  if (noMotion()) return done()
  if (useSheet.value) {
    const keyframes: PropertyIndexedKeyframes = reduceMotion()
      ? { opacity: [1, 0] }
      : { opacity: [1, 0], translate: ['0 0', '0 28%'] }
    element.animate(keyframes, { duration: reduceMotion() ? 110 : 180, easing: easeInQuad, fill: 'forwards' }).finished.then(done, done)
    return
  }
  springLeave(element, done)
}

function onMenuClick(event: MouseEvent) {
  if ((event.target as Element | null)?.closest('[role="menuitem"]:not(:disabled)')) close()
}

function onMenuKeydown(event: KeyboardEvent) {
  const items = [...(menuEl.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
  if (!items.length) return
  const index = items.indexOf(document.activeElement as HTMLElement)
  let next: number | undefined
  if (event.key === 'ArrowDown') next = (index + 1 + items.length) % items.length
  else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = items.length - 1
  if (next === undefined) return
  event.preventDefault()
  items[next]?.focus()
}

let scrimPressed = false
function onScrimPointerDown(event: PointerEvent) {
  scrimPressed = event.target === scrimEl.value
}
function onScrimClick(event: MouseEvent) {
  if (scrimPressed && event.target === scrimEl.value) close()
  scrimPressed = false
}

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (!open.value || event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  close()
}, { capture: true })
useEventListener(window, 'scroll', () => { if (open.value && !useSheet.value) close() }, { passive: true })
useEventListener(window, 'resize', () => { if (open.value && menuEl.value) place(menuEl.value) }, { passive: true })
useEventListener(window, 'blur', close)

onUnmounted(() => {
  if (activeContextMenuClose === close) activeContextMenuClose = undefined
})

defineExpose({ open: openAt, close })
</script>

<template>
  <Teleport :to="teleportTo">
    <Transition :css="false" @enter="enterScrim" @leave="leaveScrim">
      <div
        v-if="open"
        ref="scrimEl"
        popover="manual"
        class="ctx-scrim"
        :class="{ 'is-sheet': useSheet }"
        @pointerdown="onScrimPointerDown"
        @click="onScrimClick"
        @contextmenu.prevent="close"
      />
    </Transition>
    <Transition :css="false" @enter="enterMenu" @leave="leaveMenu">
      <div
        v-if="open"
        ref="menuEl"
        popover="manual"
        role="menu"
        :aria-label="label"
        data-spotlight
        class="pop-menu glass-rim ctx-menu"
        :class="{ 'is-sheet': useSheet }"
        @click="onMenuClick"
        @keydown="onMenuKeydown"
      >
        <slot :close="close" />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ctx-scrim {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
}
.ctx-scrim.is-sheet {
  background: linear-gradient(to top, hsl(var(--compl-background) / 72%), hsl(var(--compl-background) / 32%) 55%, hsl(var(--compl-background) / 0%));
}

.ctx-menu {
  position: fixed;
  inset: auto;
  margin: 0;
  min-width: 14rem;
  box-sizing: border-box;
  will-change: transform, translate, scale, opacity;
}
.ctx-menu :deep(a.pop-menu-item) {
  text-decoration: none;
  cursor: pointer;
}
.ctx-menu :deep(.ctx-glyph) {
  width: 1.15em;
  height: 1.15em;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
  color: hsl(var(--text-muted));
}
.ctx-menu :deep(.pop-menu-item.danger .ctx-glyph) {
  color: currentColor;
}

.ctx-menu.is-sheet {
  inset: auto 0 0;
  width: 100%;
  max-width: none;
  max-height: 70dvh;
  padding: var(--space-3) var(--space-3) calc(var(--space-3) + env(safe-area-inset-bottom));
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: hsl(var(--surface-raised));
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
.ctx-menu.is-sheet :deep(.pop-menu-item) {
  min-height: var(--size-l);
}
</style>
