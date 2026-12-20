<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { useEventListener, useMutationObserver, useResizeObserver } from '@vueuse/core'
import { activeIds, keyCaps, shortcut } from '@/modules/shortcuts'
import { controls } from '@/modules/controls'
import { reduceMotion } from '@/modules/interfaceSettings'
import { popoverLeave } from '@/modules/motion'

// One top-layer popover, including for controls inside dialogs and scrolling panels.
const id = useId()
const tip = ref<HTMLElement>()
const anchor = shallowRef<HTMLElement>()
const label = ref('')
const action = ref('')
const keys = computed(() => controls.value.hints && (action.value === 'close' || activeIds.value.has(action.value))
  ? shortcut(action.value).keys : [])
let timer: ReturnType<typeof setTimeout>
let lastHiddenAt = -Infinity

function hide() {
  clearTimeout(timer)
  const el = anchor.value
  if (el) {
    const descriptions = el.getAttribute('aria-describedby')?.split(' ').filter(token => token !== id)
    if (descriptions?.length) el.setAttribute('aria-describedby', descriptions.join(' '))
    else el.removeAttribute('aria-describedby')
  }
  anchor.value = undefined
  const box = tip.value
  if (box?.matches?.(':popover-open')) {
    popoverLeave(box, reduceMotion() ? { opacity: 0 } : { opacity: 0, scale: 0.97 })
    lastHiddenAt = performance.now()
  }
  box?.hidePopover?.()
}

function place() {
  const el = anchor.value
  const box = tip.value
  if (!el || !box || !el.getClientRects().length) return hide()
  if (!box.matches(':popover-open')) return
  // Measure against the full viewport, never constrained by a previous offset or scale.
  box.style.left = '0px'
  box.style.top = '0px'
  box.style.bottom = 'auto'
  const vw = document.documentElement.clientWidth || innerWidth
  const vh = document.documentElement.clientHeight || innerHeight
  const rect = el.getBoundingClientRect()
  const width = box.offsetWidth
  const height = box.offsetHeight
  const above = rect.top >= height + 12
  const x = rect.left + (rect.width - width) / 2
  const y = above ? rect.top - height - 8 : rect.bottom + 8
  const left = Math.round(Math.max(4, Math.min(x, vw - width - 4)))
  const top = Math.round(Math.max(4, Math.min(y, vh - height - 4)))
  const originX = Math.round(Math.max(0, Math.min(width, rect.left + rect.width / 2 - left)))
  const originY = above ? height : 0
  box.style.left = `${left}px`
  if (above) {
    box.style.top = 'auto'
    box.style.bottom = `${Math.round(vh - (top + height))}px`
  } else {
    box.style.bottom = 'auto'
    box.style.top = `${top}px`
  }
  box.style.transformOrigin = `${originX}px ${originY}px`
  box.style.setProperty('--tip-dy', above ? '4px' : '-4px')
}

useResizeObserver(anchor, place)
useResizeObserver(tip, () => { if (anchor.value) place() })

function read() {
  const el = anchor.value
  if (!el?.dataset.tip) return hide()
  // Compare rendered text only. An icon's accessible name isn't a visible label.
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
  label.value = normalize(el.innerText) === normalize(el.dataset.tip) ? '' : el.dataset.tip
  action.value = el.dataset.shortcut ?? ''
}
useMutationObserver(anchor, read, {
  attributes: true, attributeFilter: ['data-tip', 'data-shortcut'],
  childList: true, characterData: true, subtree: true
})
const hasContent = computed(() => Boolean(label.value || keys.value.length))
watch(hasContent, visible => {
  if (!visible && anchor.value) hide()
})

async function show(el: HTMLElement, transient = false) {
  hide()
  if (!el.isConnected || !el.dataset.tip || !tip.value?.showPopover) return
  anchor.value = el
  read()
  if (!hasContent.value) {
    anchor.value = undefined
    return
  }
  await nextTick()
  if (anchor.value !== el || !el.isConnected || !hasContent.value || !tip.value?.showPopover) return
  el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby'), id].filter(Boolean).join(' '))
  tip.value.showPopover()
  place()
  if (transient) timer = setTimeout(hide, 1400)
}

function target(node: EventTarget | null) {
  return node instanceof Element ? node.closest<HTMLElement>('[data-tip]') : null
}

useEventListener(window, 'pointerover', event => {
  const el = target(event.target)
  if (event.pointerType !== 'mouse' || !el || el === target(event.relatedTarget)) return
  hide()
  const delay = performance.now() - lastHiddenAt < 400 ? 0 : 350
  if (delay === 0) show(el)
  else timer = setTimeout(() => show(el), delay)
}, true)
useEventListener(window, 'pointerout', event => {
  if (event.pointerType === 'mouse' && target(event.target) !== target(event.relatedTarget)) hide()
}, true)
// Focus a tap moved (a card that focuses its close button on opening)
// shows no tip: Safari counts that focus as visible, yet nobody is reading
// tips with a finger. A key pressed since brings them back.
let touched = false
useEventListener(window, 'focusin', event => {
  const el = target(event.target)
  if (el?.matches(':focus-visible') && !touched) show(el)
}, true)
useEventListener(window, 'focusout', hide, true)
useEventListener(window, 'pointerdown', event => {
  touched = event.pointerType === 'touch' || event.pointerType === 'pen'
  hide()
}, true)
useEventListener(window, 'click', event => {
  const el = target(event.target)
  if (el?.hasAttribute('data-tip-feedback')) {
    const type = (event as PointerEvent).pointerType
    show(el, type === 'touch' || type === 'pen')
  } else hide()
}, true)
useEventListener(window, 'keydown', event => {
  touched = false
  if (event.key === 'Escape') hide()
}, true)
useEventListener(window, 'scroll', hide, { capture: true, passive: true })
useEventListener(window, 'resize', hide)
useEventListener(window, 'blur', hide)
onBeforeUnmount(hide)
</script>

<template>
  <div :id="id" ref="tip" popover="manual" role="tooltip" class="app-tooltip glass-rim">
    <span v-if="label">{{ label }}</span>
    <span v-for="(key, index) in keys" :key="key" class="binding">
      <span v-if="index" class="or">or</span>
      <template v-for="(stroke, step) in key.split(' ')" :key="step">
        <span v-if="step">›</span>
        <kbd v-for="(cap, i) in keyCaps(stroke)" :key="i">{{ cap }}</kbd>
      </template>
    </span>
  </div>
</template>

<style scoped>
.app-tooltip {
  position: fixed;
  inset: 0 auto auto 0;
  margin: 0;
  padding: 0.3rem 0.65rem;
  border: 0;
  /* Half a line plus the padding: one line is a pill, more stay rounded */
  border-radius: calc(0.5lh + 0.3rem);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-s);
  font-weight: 700;
  max-width: min(28rem, calc(100vw - 8px));
  box-sizing: border-box;
  overflow-wrap: anywhere;
  text-wrap: balance;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  translate: 0 var(--tip-dy, 4px);
  scale: 0.97;
  transition:
    opacity var(--dur-snap) var(--ease-out-soft),
    translate var(--dur-snap) var(--ease-out-soft),
    scale var(--dur-snap) var(--ease-out-soft);
}

.app-tooltip:popover-open {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  opacity: 1;
  translate: 0 0;
  scale: 1;
}

@starting-style {
  .app-tooltip:popover-open {
    opacity: 0;
    translate: 0 var(--tip-dy, 4px);
    scale: 0.97;
  }
}

:global(html.reduce-motion) .app-tooltip {
  translate: 0 0;
  scale: 1;
}

@media (prefers-reduced-motion: reduce) {
  .app-tooltip {
    translate: 0 0;
    scale: 1;
  }
  @starting-style {
    .app-tooltip:popover-open {
      translate: 0 0;
      scale: 1;
    }
  }
}

.binding {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  white-space: nowrap;
}
.or { opacity: 0.7; margin-right: 0.2rem; }
</style>
