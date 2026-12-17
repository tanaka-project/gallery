<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { springEnter, springLeave, stopMotion } from '@/modules/motion'
import moreIcon from '@/assets/search/more.svg'
import { boardLabel, searchFiltersLabel, searchLabel, searchLink, searchParts, type Activity } from '@/modules/activity'
import { displayTag, parseTagQuery, ratingOptions, searchFilters, tagName } from '@/modules/searchQuery'
import { tagCategoryKey } from '@/modules/tagCategories'
import { Mode, useUiStore } from '@/stores/ui'

const props = defineProps<{
  timeline?: boolean
  search: Activity['searches'][number]
  now: number
  editing: boolean
  selected: boolean
  busy: boolean
}>()
const emit = defineEmits<{ select: []; remove: []; pin: [] }>()
const ui = useUiStore()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const menuId = useId()
const open = ref(false)
const parts = computed(() => searchParts(props.search))
const tags = computed(() => parts.value.tags)
const ratings = computed(() => {
  const allowed = searchFilters({ ...props.search }).ratings
  return ratingOptions.filter(option => !allowed || allowed.includes(option.value))
})
const timestamp = computed(() => new Date(props.search.seenAt ?? ''))
const age = computed(() => {
  const minutes = Math.floor((props.now - timestamp.value.getTime()) / 60000)
  if (minutes < 1) return 'Now'
  if (minutes < 60) return minutes + 'm'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h'
  return timestamp.value.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
})
const description = computed(() => [searchLabel(props.search), boardLabel(props.search.board),
  searchFiltersLabel(props.search)].filter(Boolean).join(' · '))
const pinLabel = computed(() => props.search.pinnedAt ? 'Unpin from Home' : 'Pin to Home')
function edit() {
  ui.searchDraft = props.search
  ui.mode = Mode.Search
}

// The top layer keeps the actions clear of the scrolling history column.
// Native toggle is queued after opening and may arrive after a paint. Keep
// the panel hidden until it has a position, including on a rapid reopen.
function beforeToggle(event: Event) {
  const panel = event.currentTarget as HTMLElement
  if ((event as ToggleEvent).newState === 'open') {
    stopMotion(panel)
    panel.style.visibility = 'hidden'
    requestAnimationFrame(showMenu)
  } else {
    open.value = false
    springLeave(panel, () => {})
  }
}

function showMenu() {
  const panel = menu.value
  const anchor = trigger.value
  if (!panel || !anchor || open.value || !panel.matches(':popover-open')) return
  const rect = anchor.closest('li')!.getBoundingClientRect()
  const above = rect.bottom + panel.offsetHeight + 8 > innerHeight && rect.top > panel.offsetHeight + 4
  panel.style.left = Math.max(4, rect.right - panel.offsetWidth) + 'px'
  const top = above ? rect.top - panel.offsetHeight - 4 : rect.bottom + 4
  panel.style.top = Math.min(top, innerHeight - panel.offsetHeight - 4) + 'px'
  panel.style.transformOrigin = above ? '100% 100%' : '100% 0%'
  panel.style.visibility = 'visible'
  open.value = true
  springEnter(panel, () => {})
}
watch(open, (shown, _, onCleanup) => {
  if (!shown) return
  const close = () => menu.value?.hidePopover()
  window.addEventListener('scroll', close, true)
  window.addEventListener('resize', close)
  onCleanup(() => {
    window.removeEventListener('scroll', close, true)
    window.removeEventListener('resize', close)
  })
})
let start: Touch | undefined
function swipe(event: TouchEvent) {
  const end = event.changedTouches[0]
  if (!start || !end || props.editing) return
  const dx = end.clientX - start.clientX
  if (Math.abs(dx) > 40 && Math.abs(dx) > 2 * Math.abs(end.clientY - start.clientY)) {
    menu.value?.togglePopover(dx < 0)
    if (event.cancelable) event.preventDefault()
  }
  start = undefined
}
</script>

<template>
  <li class="list-row" :class="{ inline: timeline }" @touchstart.passive="start = $event.touches.length === 1 ? $event.touches[0] : undefined" @touchend="swipe">
    <component :is="editing ? (timeline ? 'span' : 'label') : 'RouterLink'" class="list-main" :class="{ check: editing && !timeline }"
      :to="editing ? undefined : searchLink(search)" :aria-label="editing ? undefined : description">
      <input v-if="editing && !timeline" type="checkbox" :checked="selected" :aria-label="description" :disabled="busy" @change="emit('select')">
      <span class="summary">
        <span class="list-title terms" :data-tip="description">
          <template v-for="(tag, i) in tags" :key="i">
            <span v-if="i" class="separator"> · </span>
            <span :class="['tag-' + tagCategoryKey(tagName(tag)), { excluded: tag.startsWith('-') }]">{{ tag.startsWith('-') ? '−' : '' }}{{ displayTag(tag) }}</span>
          </template>
          <template v-if="!tags.length">All posts</template>
        </span>
        <span class="list-meta details">
          <svg v-if="timeline && search.pinnedAt" viewBox="0 0 24 24" aria-label="Pinned" class="pinned"><path d="M12 17v5M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z" /></svg>
          <span class="board">{{ boardLabel(search.board) }}</span>
          <span class="ratings">
            <Icon v-for="rating in ratings" :key="rating.value" :name="'rating-' + rating.value" size="1rem"
              :style="{ color: 'hsl(var(--rating-' + rating.value + '))' }" :data-tip="rating.label" />
          </span>
          <span v-for="detail in parts.details" :key="detail">{{ detail }}</span>
        </span>
      </span>
    </component>
    <template v-if="!editing">
      <button ref="trigger" class="button button-quiet button-icon button-m" aria-label="Search actions"
        data-tip="Search actions" :aria-expanded="open" :popovertarget="menuId">
        <img :src="moreIcon" alt="">
      </button>
      <div :id="menuId" ref="menu" class="popover glass-rim" popover="auto" @beforetoggle="beforeToggle">
        <div class="list" role="group" aria-label="Search actions" @click="menu?.hidePopover()">
          <button class="list-row" :disabled="busy" @click="emit('pin')">
            <svg viewBox="0 0 24 24" aria-hidden="true" :class="{ pinned: search.pinnedAt }">
              <path d="M12 17v5M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z" />
            </svg>
            {{ pinLabel }}
          </button>
          <button class="list-row" @click="edit">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1Z M14 6l4 4" /></svg>
            Edit search
          </button>
          <button class="list-row button-quiet button-danger" :disabled="busy" @click="emit('remove')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7" /></svg>
            Remove from history
          </button>
        </div>
      </div>
    </template>
    <div v-if="!timeline" class="list-meta stamp">
      <time v-if="search.seenAt" :datetime="search.seenAt" :data-tip="timestamp.toLocaleString()" :aria-label="timestamp.toLocaleString()">{{ age }}</time>
      <svg v-if="search.pinnedAt" viewBox="0 0 24 24" aria-label="Pinned" class="pinned"><path d="M12 17v5M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z" /></svg>
    </div>
  </li>
</template>

<style scoped>
/* The time ends the row, inset as the row's text starts. */
li.list-row { gap: var(--space-2); padding-inline-end: 0.75rem; touch-action: pan-y pinch-zoom; }
.list-main { padding-block: var(--space-2); padding-inline-end: 0; }
li.inline { padding: 0; gap: var(--space-1); }
.inline .list-main { padding: 0; }
.inline .terms { -webkit-line-clamp: unset; }
.inline .details { row-gap: var(--space-1); }
.inline .board { max-width: 100%; }
.summary { display: grid; min-width: 0; }
.terms {
  white-space: normal;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.separator { color: hsl(var(--text-muted)); }
.excluded { color: hsl(var(--danger)); }
.details { display: flex; flex-wrap: wrap; align-items: center; column-gap: var(--space-2); }
.board { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ratings { display: inline-flex; gap: var(--space-1); }
.stamp { display: grid; justify-items: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
svg:not(.icon) { width: 1.1rem; height: 1.1rem; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.pinned { color: hsl(var(--primary-light)); fill: currentColor; transform: rotate(30deg); }
.stamp .pinned { width: 1rem; height: 1rem; }
.popover {
  inset: auto;
  margin: 0;
  padding: 0;
  border: 0;
  color: inherit;
  visibility: hidden;
  transition: display var(--dur-glide) allow-discrete, overlay var(--dur-glide) allow-discrete;
}
.popover:not(:popover-open) { opacity: 0; pointer-events: none; }
.popover .list { background: transparent; }
button.list-row {
  border: 0;
  padding-inline: var(--space-3);
  font-size: var(--type-body);
  font-weight: 600;
  text-align: start;
}
button.list-row:not(.button-danger) { color: inherit; }
button.list-row svg { flex: none; }
</style>
