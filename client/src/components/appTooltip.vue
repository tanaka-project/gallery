<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { useEventListener, useMutationObserver, useResizeObserver } from '@vueuse/core'
import { activeIds, keyCaps, shortcut } from '@/modules/shortcuts'
import { controls } from '@/modules/controls'

// One top-layer popover, including for controls inside dialogs and scrolling panels.
const id = useId()
const tip = ref<HTMLElement>()
const anchor = shallowRef<HTMLElement>()
const label = ref('')
const action = ref('')
const keys = computed(() => controls.value.hints && (action.value === 'close' || activeIds.value.has(action.value))
  ? shortcut(action.value).keys : [])
let timer: ReturnType<typeof setTimeout>

function hide() {
  clearTimeout(timer)
  const el = anchor.value
  if (el) {
    const descriptions = el.getAttribute('aria-describedby')?.split(' ').filter(token => token !== id)
    if (descriptions?.length) el.setAttribute('aria-describedby', descriptions.join(' '))
    else el.removeAttribute('aria-describedby')
  }
  anchor.value = undefined
  tip.value?.hidePopover?.()
}

function place() {
  const el = anchor.value
  const box = tip.value
  if (!el || !box || !el.getClientRects().length) return hide()
  const rect = el.getBoundingClientRect()
  const { width, height } = box.getBoundingClientRect()
  const x = rect.left + (rect.width - width) / 2
  const y = rect.top >= height + 12 ? rect.top - height - 8 : rect.bottom + 8
  box.style.left = Math.max(4, Math.min(x, innerWidth - width - 4)) + 'px'
  box.style.top = Math.max(4, Math.min(y, innerHeight - height - 4)) + 'px'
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

function show(el: HTMLElement, transient = false) {
  hide()
  if (!el.isConnected || !el.dataset.tip || !tip.value?.showPopover) return
  anchor.value = el
  read()
  if (!hasContent.value) {
    anchor.value = undefined
    return
  }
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
  timer = setTimeout(() => show(el), 350)
}, true)
useEventListener(window, 'pointerout', event => {
  if (event.pointerType === 'mouse' && target(event.target) !== target(event.relatedTarget)) hide()
}, true)
useEventListener(window, 'focusin', event => {
  const el = target(event.target)
  if (el?.matches(':focus-visible')) show(el)
}, true)
useEventListener(window, 'focusout', hide, true)
useEventListener(window, 'pointerdown', hide, true)
useEventListener(window, 'click', event => {
  const el = target(event.target)
  if (el?.hasAttribute('data-tip-feedback')) {
    const type = (event as PointerEvent).pointerType
    show(el, type === 'touch' || type === 'pen')
  } else hide()
}, true)
useEventListener(window, 'keydown', event => {
  if (event.key === 'Escape') hide()
}, true)
useEventListener(window, 'scroll', hide, { capture: true, passive: true })
useEventListener(window, 'resize', hide)
useEventListener(window, 'blur', hide)
onBeforeUnmount(hide)
</script>

<template>
  <div :id="id" ref="tip" popover="manual" role="tooltip" class="app-tooltip">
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
  inset: auto;
  margin: 0;
  padding: 0.3rem 0.65rem;
  border: 0;
  border-radius: 1rem;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: 0.75rem;
  font-weight: 700;
  max-width: min(28rem, calc(100vw - 8px));
  box-sizing: border-box;
  overflow-wrap: anywhere;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease, display 120ms allow-discrete, overlay 120ms allow-discrete;
}

.app-tooltip:popover-open {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  opacity: 1;
}

@starting-style {
  .app-tooltip:popover-open {
    opacity: 0;
  }
}

.binding {
  display: inline-flex;
  align-items: center;
  gap: 0.18rem;
}
.or { opacity: 0.7; margin-right: 0.2rem; }
kbd {
  font: inherit;
  min-width: 1.25rem;
  padding-inline: 0.25rem;
  border-radius: 0.35rem;
  background: hsl(var(--neutral-light) / 0.14);
  box-shadow: inset 0 -1px hsl(var(--neutral-light) / 0.18);
}
</style>
