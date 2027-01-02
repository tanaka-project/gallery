<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import { noMotion, reduceMotion } from '@/modules/interfaceSettings'
import { cssEase, growFrom, popoverLeave, springEnter, stopMotion } from '@/modules/motion'

// A menu that pops out of its trigger (docs/design-system.md, Popouts and
// menus). A popover in the top layer, so it light-dismisses and a second
// press on the trigger closes it; anchored under the trigger and flipped
// above it near the window's bottom; on the phone (sheet) a card from the
// bottom edge over a scrim that dims the page and closes it, rather than a
// click outside, which would also press what lies under it. Items are buttons with role menuitem or menuitemradio and
// the .pop-menu-item class; .pop-menu-label heads a group.
//
// The trigger comes through its slot, bound to the menu by id:
//   <PopMenu label="Search in">
//     <template #trigger="{ id, open }">
//       <button type="button" :popovertarget="id" aria-haspopup="menu" :aria-expanded="open">…</button>
//     </template>
//     <template #default="{ close }">…items…</template>
//   </PopMenu>
const props = withDefaults(defineProps<{
  /** The menu's accessible name. */
  label: string
  /** A card from the bottom edge instead of a menu under the trigger. */
  sheet?: boolean
  /** Which edge of the trigger the menu lines up with. */
  align?: 'start' | 'end'
  /** The trigger hangs into the margin (button-hang): line up with its shape. */
  hang?: boolean
}>(), { sheet: false, align: 'start', hang: false })

const emit = defineEmits<{ open: []; close: [] }>()

const id = useId()
/** A per-instance anchor name; the anchor is the wrapper, not the trigger,
    which shrinks when pressed and would carry the menu along. */
const anchor = `--pop${id.replace(/[^a-z0-9]/gi, '')}`
const open = ref(false)
const wrap = ref<HTMLElement>()
const menu = ref<HTMLElement>()
/** Placed above the trigger, where there is no room under it. */
const above = ref(false)

function close() {
  menu.value?.hidePopover()
}

function trigger() {
  return wrap.value?.querySelector<HTMLElement>(`[popovertarget="${id}"]`)
}

function items() {
  return [...(menu.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])]
}

function beforeToggle(event: Event) {
  const element = menu.value!
  if ((event as ToggleEvent).newState !== 'open') {
    // Focus inside goes back to the trigger; focus that moved elsewhere
    // (a click outside) stays where it went.
    if (element.contains(document.activeElement)) trigger()?.focus({ preventScroll: true })
    popoverLeave(element, props.sheet && !reduceMotion() ? { opacity: 0, translate: '0 30%' } : undefined)
    return
  }
  setAbove(element, false)
  // Without anchor positioning, place it under the wrapper once.
  if (!props.sheet && !CSS.supports('position-area: block-end')) {
    const box = wrap.value!.getBoundingClientRect()
    element.style.top = `${box.bottom + 4}px`
    if (props.align === 'end') element.style.right = `${window.innerWidth - box.right}px`
    else element.style.left = `${box.left}px`
  }
  // Held unseen until toggle, when it is laid out and can grow from the
  // point that opened it.
  stopMotion(element)
  if (!noMotion()) element.style.opacity = '0'
}

function setAbove(element: HTMLElement, value: boolean) {
  above.value = value
  element.classList.toggle('pop-menu-above', value)
}

// position-try-fallbacks should flip it, but Safari 26 measures the room
// against a scrolling page's whole height rather than the window, so it
// never flips there. Laid out and still unseen, it is measured here and
// moved above when it runs past the window's bottom and above has more room.
function flip(element: HTMLElement) {
  const viewport = window.visualViewport?.height ?? window.innerHeight
  const box = element.getBoundingClientRect()
  const anchorBox = wrap.value!.getBoundingClientRect()
  if (box.bottom <= viewport || box.top < anchorBox.top) return
  if (anchorBox.top <= viewport - anchorBox.bottom) return
  setAbove(element, true)
  if (!CSS.supports('position-area: block-end')) element.style.top = `${Math.max(4, anchorBox.top - 4 - box.height)}px`
}

function toggled(event: Event) {
  const element = menu.value!
  open.value = (event as ToggleEvent).newState === 'open'
  if (!open.value) return emit('close')
  if (!props.sheet) flip(element)
  element.style.opacity = ''
  if (!noMotion()) {
    if (props.sheet) {
      element.querySelector('.pop-menu-scrim')?.animate({ opacity: [0, 1] }, { duration: 280, easing: cssEase('--ease-out-soft') })
      if (!reduceMotion()) element.querySelector('.pop-menu-card')?.animate({ translate: ['0 100%', '0 0'] }, { duration: 280, easing: cssEase('--ease-out-soft') })
    } else {
      growFrom(element, trigger())
      springEnter(element, () => {})
    }
  }
  emit('open')
  // Without scrolling: the sheet's card is still below the edge, and focus
  // would scroll the sheet up by its height until the slide ended.
  void nextTick(() => (menu.value?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items()[0])?.focus({ preventScroll: true }))
}

// The sheet is a manual popover that covers the window: the scrim around
// its card. A tap outside the card lands on the scrim and closes it without
// pressing what is under it, and a press that began before it opened (a
// long press) does not close it on release: only a press on the scrim does.
let pressedScrim = false
function scrimDown(event: PointerEvent) {
  pressedScrim = props.sheet && (event.target as HTMLElement).classList.contains('pop-menu-scrim')
}
function clicked(event: MouseEvent) {
  if ((event.target as HTMLElement).closest('[role=menuitem], [role=menuitemradio]')) return close()
  if (pressedScrim && (event.target as HTMLElement).classList.contains('pop-menu-scrim')) close()
  pressedScrim = false
}

function keydown(event: KeyboardEvent) {
  // Escape closes only the menu; Safari would also close a dialog around it.
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  const list = items()
  const index = list.indexOf(document.activeElement as HTMLElement)
  const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : undefined
  if (next === undefined) return
  event.preventDefault()
  list[(next + list.length) % list.length]?.focus()
}

defineExpose({ close })
</script>

<template>
  <span ref="wrap" class="pop-menu-anchor" :style="{ anchorName: anchor }">
    <slot name="trigger" :id="id" :open="open" />
    <div
      :id="id"
      ref="menu"
      :popover="sheet ? 'manual' : 'auto'"
      class="pop-menu glass-rim"
      :class="{ 'pop-menu-sheet': sheet, 'pop-menu-end': align === 'end', 'pop-menu-hang': hang, 'pop-menu-above': above }"
      role="menu"
      :aria-label="label"
      :style="{ positionAnchor: anchor }"
      @beforetoggle="beforeToggle"
      @toggle="toggled"
      @keydown="keydown"
      @pointerdown="scrimDown"
      @click="clicked"
    >
      <template v-if="sheet">
        <div class="pop-menu-scrim" />
        <div class="pop-menu-card"><slot :close="close" /></div>
      </template>
      <slot v-else :close="close" />
    </div>
  </span>
</template>

<style>
.pop-menu-anchor { display: inline-flex; }

.pop-menu {
  min-width: 15rem;
  max-height: min(28rem, 80dvh);
  margin: 0;
  padding: var(--space-2);
  overflow: auto;
  overscroll-behavior: contain;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-l);
  text-align: start;
}
.pop-menu:popover-open { display: grid; align-content: start; gap: var(--space-1); }

@supports (position-area: block-end) {
  .pop-menu:not(.pop-menu-sheet) {
    inset: auto;
    position-area: block-end span-inline-end;
    position-try-fallbacks: flip-block;
    margin-block: var(--space-1);
  }
  .pop-menu-end:not(.pop-menu-sheet) { position-area: block-end span-inline-start; }
  .pop-menu-above:not(.pop-menu-sheet) { position-area: block-start span-inline-end; position-try-fallbacks: none; }
  .pop-menu-above.pop-menu-end:not(.pop-menu-sheet) { position-area: block-start span-inline-start; }
  /* A hanging trigger's shape starts a margin's width before its box. */
  .pop-menu-hang:not(.pop-menu-sheet) { margin-inline-start: calc(var(--inset-m) * -1); }
}

.pop-menu-label {
  margin: 0;
  padding: var(--space-2) var(--inset-m) 0;
  -webkit-user-select: none;
  user-select: none;
}
.pop-menu-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--size-m);
  padding-inline: var(--inset-m);
  border: 0;
  border-radius: calc(var(--radius-m) - var(--space-2));
  font: inherit;
  font-weight: 700;
  text-align: start;
  text-decoration: none;
  /* iOS paints button text in its system blue unless told otherwise. */
  color: inherit;
}
a.pop-menu-item { cursor: pointer; }
.pop-menu-item .icon { width: 1.25em; height: 1.25em; flex: none; }
.pop-menu-item small { margin-inline-start: auto; color: hsl(var(--text-muted)); font-size: var(--type-meta); font-weight: 600; }
/* The checked item is marked with the sun, as the current place is. */
.pop-menu-item[aria-checked='true'] {
  background: linear-gradient(to bottom, hsl(var(--primary-light) / 22%), hsl(var(--primary-light) / 12%));
}

/* The phone: a card from the bottom edge, with taller rows. */
.pop-menu-sheet {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  padding: 0;
  /* clip, not hidden: nothing may scroll it to show the card mid-slide */
  overflow: clip;
  border-radius: 0;
  background: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
}
.pop-menu-sheet:popover-open { display: block; }
/* No rim on the scrim; the card is the sheet. */
.pop-menu-sheet.glass-rim::after { content: none; }
/* The scrim: the page dims toward the card. */
.pop-menu-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, hsl(var(--compl-background) / 70%), hsl(var(--compl-background) / 30%) 55%, hsl(var(--compl-background) / 0%));
}
.pop-menu-card {
  position: absolute;
  inset: auto 0 0;
  display: grid;
  align-content: start;
  gap: var(--space-1);
  max-height: 70dvh;
  box-sizing: border-box;
  padding: var(--space-3) var(--space-3) calc(var(--space-3) + env(safe-area-inset-bottom));
  overflow: auto;
  overscroll-behavior: contain;
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: hsl(var(--surface-raised));
  box-shadow: var(--popout-shadow);
}
.pop-menu-sheet .pop-menu-item { min-height: var(--size-l); }
</style>
