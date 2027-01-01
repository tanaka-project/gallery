<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useRouter } from 'vue-router'
import { boardLabel, searchFiltersLabel, searchLabel, searchLink, searchParts, type Activity } from '@/modules/activity'
import { displayTag, parseTagQuery, ratingOptions, searchFilters, tagName } from '@/modules/searchQuery'
import { tagCategoryKey } from '@/modules/tagCategories'
import { announce } from '@/modules/shortcuts'
import { isMobileKey } from '@/types/symbols'
import { Mode, useUiStore } from '@/stores/ui'
import ContextMenu from '@/components/contextMenu.vue'

const props = defineProps<{
  /** A visit's head in the timeline: the time leads, the visit's own
      checkbox (checkId) replaces the search's, the stamp is left out, and
      remove acts on the visit rather than the search everywhere. */
  timeline?: boolean
  checkId?: string
  search: Activity['searches'][number]
  now: number
  editing: boolean
  selected: boolean
  busy: boolean
}>()
const emit = defineEmits<{ select: []; remove: []; pin: [] }>()
const router = useRouter()
const ui = useUiStore()
const mobile = inject(isMobileKey, computed(() => false))
const trigger = ref<HTMLButtonElement>()
const ctxMenu = ref<InstanceType<typeof ContextMenu>>()
const searchHref = computed(() => router.resolve(searchLink(props.search)).href)

function openContextMenu(event: MouseEvent) {
  if (props.editing) return
  ctxMenu.value?.open(event)
}

async function copySearchLink() {
  try {
    await navigator.clipboard.writeText(new URL(searchHref.value, location.origin).href)
    announce('Link copied')
  } catch {
    announce('Could not copy to clipboard.')
  }
}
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

// A sideways swipe on the row opens its actions, as the menu button does.
let start: Touch | undefined
function swipe(event: TouchEvent) {
  const end = event.changedTouches[0]
  if (!start || !end || props.editing) return
  const dx = end.clientX - start.clientX
  if (Math.abs(dx) > 40 && Math.abs(dx) > 2 * Math.abs(end.clientY - start.clientY)) {
    const id = trigger.value?.getAttribute('popovertarget')
    if (id) document.getElementById(id)?.togglePopover(dx < 0)
    if (event.cancelable) event.preventDefault()
  }
  start = undefined
}
</script>

<template>
  <li class="list-row" :class="{ inline: timeline }" @touchstart.passive="start = $event.touches.length === 1 ? $event.touches[0] : undefined" @touchend="swipe" @contextmenu="openContextMenu">
    <component :is="editing ? 'label' : 'RouterLink'" class="list-main" :class="{ check: editing && !timeline }"
      :for="editing && timeline ? checkId : undefined"
      :to="editing ? undefined : searchLink(search)" :aria-label="editing ? undefined : description">
      <input v-if="editing && !timeline" type="checkbox" :checked="selected" :aria-label="description" :disabled="busy" @change="emit('select')">
      <span class="summary">
        <slot name="lead" />
        <span class="list-title terms" :data-tip="description">
          <template v-for="(tag, i) in tags" :key="i">
            <span v-if="i" class="separator"> · </span>
            <span :class="['tag-' + tagCategoryKey(tagName(tag)), { excluded: tag.startsWith('-') }]">{{ tag.startsWith('-') ? '−' : '' }}{{ displayTag(tag) }}</span>
          </template>
          <template v-if="!tags.length">All posts</template>
        </span>
        <span class="list-meta details">
          <Icon v-if="timeline && search.pinnedAt" name="ui-pin" aria-label="Pinned" class="pinned" />
          <span class="board">{{ boardLabel(search.board) }}</span>
          <span class="ratings">
            <Icon v-for="rating in ratings" :key="rating.value" :name="'rating-' + rating.value" size="1rem"
              :style="{ color: 'hsl(var(--rating-' + rating.value + '))' }" :data-tip="rating.label" />
          </span>
          <span v-for="detail in parts.details" :key="detail">{{ detail }}</span>
        </span>
      </span>
    </component>
    <span v-if="!editing || $slots.end" class="row-actions">
      <!-- In the timeline the button sits at the start of the row, across the rail. -->
      <PopMenu v-if="!editing" label="Search actions" :sheet="mobile" :align="timeline ? 'start' : 'end'">
        <template #trigger="{ id, open }">
          <button ref="trigger" type="button" class="button button-quiet button-icon button-m" aria-label="Search actions"
            data-tip="Search actions" aria-haspopup="menu" :aria-expanded="open" :popovertarget="id">
            <Icon name="ui-ellipsis" />
          </button>
        </template>
        <p v-if="mobile" class="pop-menu-label list-meta" aria-hidden="true">{{ searchLabel(search) || 'All posts' }}</p>
        <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" :disabled="busy" @click="emit('pin')">
          <Icon name="ui-pin" :class="{ pinned: search.pinnedAt }" />
          {{ pinLabel }}
        </button>
        <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" @click="edit">
          <Icon name="ui-pencil" />
          Edit search
        </button>
        <button type="button" class="list-row pop-menu-item danger" role="menuitem" tabindex="-1" :disabled="busy" @click="emit('remove')">
          <Icon name="ui-trash" />
          {{ timeline ? 'Remove visit' : 'Remove from history' }}
        </button>
      </PopMenu>
      <slot v-else name="end" />
    </span>
    <div v-if="!timeline" class="list-meta stamp">
      <time v-if="search.seenAt" :datetime="search.seenAt" :data-tip="timestamp.toLocaleString()" :aria-label="timestamp.toLocaleString()">{{ age }}</time>
      <Icon v-if="search.pinnedAt" name="ui-pin" aria-label="Pinned" class="pinned" />
    </div>

    <ContextMenu ref="ctxMenu" :label="searchLabel(search) || 'Search actions'">
      <p class="pop-menu-label list-meta" aria-hidden="true">{{ searchLabel(search) || 'All posts' }}</p>
      <a :href="searchHref" target="_blank" rel="noopener noreferrer" class="list-row pop-menu-item" role="menuitem">
        <Icon name="ui-external-link" class="ctx-glyph" />
        Open in new tab
      </a>
      <button type="button" class="list-row pop-menu-item" role="menuitem" :disabled="busy" @click="emit('pin')">
        <Icon name="ui-pin" class="ctx-glyph" :class="{ pinned: search.pinnedAt }" />
        {{ pinLabel }}
      </button>
      <button type="button" class="list-row pop-menu-item" role="menuitem" @click="edit">
        <Icon name="ui-pencil" class="ctx-glyph" />
        Edit search
      </button>
      <button type="button" class="list-row pop-menu-item" role="menuitem" @click="copySearchLink">
        <Icon name="ui-link" class="ctx-glyph" />
        Copy link
      </button>
      <button type="button" class="list-row pop-menu-item danger" role="menuitem" :disabled="busy" @click="emit('remove')">
        <Icon name="ui-trash" class="ctx-glyph" />
        {{ timeline ? 'Remove visit' : 'Remove from history' }}
      </button>
    </ContextMenu>
  </li>
</template>

<style scoped>
/* The time ends the row, inset as the row's text starts. */
li.list-row { gap: var(--space-2); padding-inline-end: 0.75rem; touch-action: pan-y pinch-zoom; }
.list-main { padding-block: var(--space-2); padding-inline-end: 0; }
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
.pinned { color: hsl(var(--primary-light)); transform: rotate(30deg); }
.stamp .pinned, .details .pinned { width: 1rem; height: 1rem; flex: none; }
.row-actions { display: flex; }
/* A remove action is quiet danger, in a menu as anywhere. */
.pop-menu-item.danger { color: hsl(var(--danger)); }
.pop-menu-item .icon { width: 1.25em; height: 1.25em; flex: none; }
</style>
