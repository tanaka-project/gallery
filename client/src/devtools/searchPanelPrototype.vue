<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import RatingPicker from '@/components/ratingPicker.vue'
import RadioList from '@/components/radioList.vue'
import TagGlyph from '@/components/tagGlyph.vue'
import { displayTag, type SearchRating } from '@/modules/searchQuery'
import { reduceMotion } from '@/modules/interfaceSettings'
import clearIcon from '@/assets/search/clear.svg'
import removeIcon from '@/assets/search/remove.svg'
import tagIcon from '@/assets/search/tag.svg'
import criteriaIcon from '@/assets/search/criteria.svg'
import sortingIcon from '@/assets/search/sorting.svg'
import {
  categories, history, resultTags, scopes, shortCount, suggestions,
  type FakePost, type ListTag, type PastSearch, type Scope
} from './searchPanelData'

// Prototype of the full-height search panel (docs/technical/boards.md,
// Favorites and album search, and the redesign notes). One region under the
// field shows the tags of the results, suggestions while typing, or recent
// searches. Its first item always sits next to the field: below it on the
// desktop column, above it in the phone sheet and while browsing history,
// where the field moves down.

const props = defineProps<{ found: FakePost[]; mobile?: boolean; reading?: { done: number; total: number } }>()
const scopeId = defineModel<string>('scope', { required: true })
const terms = defineModel<string[]>('terms', { required: true })
const ratings = defineModel<SearchRating[]>('ratings', { required: true })
const sort = defineModel<string>('sort', { required: true })
const emit = defineEmits<{ close: [] }>()

const id = useId()
const scope = computed(() => scopes.find((item) => item.id === scopeId.value) ?? scopes[0])
const input = ref('')
const excludeNext = ref(false)
const historyOpen = ref(false)
const active = ref(-1)
const tab = ref<'tags' | 'criteria' | 'sorting'>('tags')
const field = ref<HTMLInputElement>()
const list = ref<HTMLElement>()
const menu = ref<HTMLElement>()
const menuOpen = ref(false)
/** The tag travelling from the list to the chosen terms, for the view transition. */
const flying = ref<string>()

const mode = computed(() => historyOpen.value ? 'history' : input.value.trim() ? 'suggest' : 'results')
/** The list grows away from the field: upward when the field is below it. */
const fieldBelow = computed(() => props.mobile || mode.value === 'history')

const sortOptions = computed(() => scope.value.kind === 'yours'
  ? [{ value: 'saved', label: scope.value.id === 'favorites' ? 'Recently favorited' : 'Album order' }, { value: 'oldest', label: 'First saved' }, { value: 'posted', label: 'Newest posts' }]
  : scope.value.kind === 'board'
    ? [{ value: 'saved', label: 'Newest' }, { value: 'score', label: 'Score' }, { value: 'favorites', label: 'Favorites' }, { value: 'random', label: 'Random' }]
    : [])

const shown = computed<ListTag[]>(() => mode.value === 'suggest'
  ? suggestions(input.value, props.found, scope.value)
  : mode.value === 'results' ? resultTags(props.found, terms.value, scope.value) : [])

const groups = computed(() => {
  const labels = { character: 'Characters', copyright: 'Series', artist: 'Artists', general: 'Tags', meta: 'Meta' }
  if (mode.value === 'suggest') return [{ key: 'all', label: 'Suggestions', tags: shown.value }]
  const limit = { character: 8, copyright: 6, artist: 6, general: 30, meta: 0 }
  return (['character', 'copyright', 'artist', 'general'] as const)
    .map((key) => ({ key, label: labels[key], tags: shown.value.filter((tag) => tag.category === key).slice(0, limit[key]) }))
    .filter((group) => group.tags.length)
})

const options = computed(() => mode.value === 'suggest' ? shown.value : [])

const heading = computed(() => {
  if (mode.value === 'history') return 'Recent searches'
  if (mode.value === 'suggest') return scope.value.kind === 'yours' ? `In ${scope.value.label}` : scope.value.kind === 'board' ? `On ${scope.value.label}` : 'On your boards'
  return scope.value.kind === 'yours' ? `In ${props.found.length} found` : 'In these results'
})

const countLabel = (tag: ListTag) => tag.count === undefined ? '' : scope.value.kind === 'board' ? shortCount(tag.count) : String(tag.count)
const countTitle = (tag: ListTag) => tag.count === undefined ? undefined : scope.value.kind === 'board'
  ? `${tag.count.toLocaleString()} posts on ${scope.value.label}`
  : `${tag.count} of these`

/** Applies a change with a view transition: the field glides, a chosen tag flies into the terms. */
async function morph(update: () => void) {
  if (!document.startViewTransition || reduceMotion()) {
    update()
    return
  }
  document.documentElement.classList.add('sp-vt')
  const transition = document.startViewTransition(async () => {
    update()
    await nextTick()
  })
  void transition.ready.catch(() => {})
  try { await transition.finished } catch { /* skipped */ }
  document.documentElement.classList.remove('sp-vt')
  flying.value = undefined
}

function addTag(name: string, exclude = excludeNext.value) {
  const term = (exclude ? '-' : '') + name
  if (terms.value.some((item) => item.replace(/^-/, '') === name)) return
  flying.value = name
  void morph(() => {
    terms.value = [...terms.value, term]
    input.value = ''
    active.value = -1
  })
}

function toggleTerm(term: string) {
  terms.value = terms.value.map((item) => item === term ? (term.startsWith('-') ? term.slice(1) : '-' + term) : item)
}

function removeTerm(term: string) {
  void morph(() => { terms.value = terms.value.filter((item) => item !== term) })
}

function clearTerms() {
  void morph(() => { terms.value = [] })
}

function openHistory(open: boolean) {
  if (historyOpen.value === open) return
  void morph(() => {
    historyOpen.value = open
    active.value = open ? 0 : -1
  })
}

function useHistory(item: PastSearch) {
  void morph(() => {
    scopeId.value = item.scope
    terms.value = [...item.terms]
    historyOpen.value = false
    active.value = -1
  })
  field.value?.focus()
}

function submit() {
  const typed = input.value.trim()
  if (mode.value === 'history' && history[active.value]) return useHistory(history[active.value])
  if (mode.value === 'suggest' && options.value[active.value]) return addTag(options.value[active.value].name)
  if (typed) {
    const exclude = typed.startsWith('-') || excludeNext.value
    return addTag(typed.replace(/^-/, '').replace(/_/g, ' '), exclude)
  }
  if (props.mobile) emit('close')
}

function keydown(event: KeyboardEvent) {
  const items = mode.value === 'history' ? history.length : options.value.length
  // "Away from the field" moves through the list: up when the list is above.
  const away = fieldBelow.value ? 'ArrowUp' : 'ArrowDown'
  const back = fieldBelow.value ? 'ArrowDown' : 'ArrowUp'
  if (event.key === 'ArrowUp' && mode.value === 'results' && !input.value) {
    event.preventDefault()
    openHistory(true)
  } else if (event.key === away && items) {
    event.preventDefault()
    active.value = Math.min(items - 1, active.value + 1)
  } else if (event.key === back && items) {
    event.preventDefault()
    if (active.value <= 0 && mode.value === 'history') openHistory(false)
    else active.value = Math.max(-1, active.value - 1)
  } else if (event.key === 'Escape' && mode.value !== 'results') {
    event.preventDefault()
    event.stopPropagation()
    if (historyOpen.value) openHistory(false)
    else input.value = ''
  } else if (event.key === 'Backspace' && !input.value && terms.value.length && !historyOpen.value) {
    removeTerm(terms.value[terms.value.length - 1])
  }
}

watch(input, () => { active.value = input.value.trim() ? 0 : -1 })
// A new search starts the list from its first item, next to the field.
watch([terms, scopeId, () => mode.value], () => { void nextTick(() => list.value?.scrollTo({ top: 0 })) })
watch(active, async (index) => {
  await nextTick()
  list.value?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
})

// The scope menu: a popover on the title, a bottom card on the phone.
function toggleMenu() {
  const element = menu.value
  if (!element) return
  if (!CSS.supports('position-area: block-end') && !props.mobile) {
    const trigger = element.previousElementSibling?.getBoundingClientRect()
    if (trigger) {
      element.style.top = `${trigger.bottom + 4}px`
      element.style.left = `${trigger.left}px`
    }
  }
  element.togglePopover()
}

function chooseScope(item: Scope) {
  menu.value?.hidePopover()
  if (item.id === scopeId.value) return
  void morph(() => { scopeId.value = item.id })
}

function menuKeydown(event: KeyboardEvent) {
  const items = [...(menu.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
  const index = items.indexOf(document.activeElement as HTMLElement)
  const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined
  if (next === undefined) return
  event.preventDefault()
  items[(next + items.length) % items.length]?.focus()
}

function menuToggled(event: Event) {
  menuOpen.value = (event as ToggleEvent).newState === 'open'
  if (menuOpen.value) void nextTick(() => menu.value?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
}

const scopeGroups = computed(() => [
  { label: '', items: scopes.filter((item) => item.kind === 'all') },
  { label: 'Yours', items: scopes.filter((item) => item.kind === 'yours') },
  { label: 'Boards', items: scopes.filter((item) => item.kind === 'board') }
])

const readingLeft = computed(() => props.reading ? props.reading.total - props.reading.done : 0)

onMounted(() => { if (!props.mobile) field.value?.focus({ preventScroll: true }) })
defineExpose({ focus: () => field.value?.focus() })
</script>

<template>
  <form
    class="sp tag-search"
    :class="{ 'sp-mobile': mobile, 'sp-history': mode === 'history', [`sp-tab-${tab}`]: mobile }"
    role="search"
    @submit.prevent="submit"
  >
    <h2 class="sp-title">
      <button
        type="button"
        class="button button-quiet sp-scope grad-type"
        :style="{ anchorName: `--${id.replace(/[^a-z0-9]/gi, '')}` }"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        @click="toggleMenu"
      >
        {{ scope.label }}
        <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <div
        ref="menu"
        popover="auto"
        class="sp-menu glass-rim"
        role="menu"
        aria-label="Search in"
        :style="{ positionAnchor: `--${id.replace(/[^a-z0-9]/gi, '')}` }"
        @toggle="menuToggled"
        @keydown="menuKeydown"
      >
        <template v-for="group in scopeGroups" :key="group.label">
          <p v-if="group.label" class="tag-category-title sp-menu-label" aria-hidden="true">{{ group.label }}</p>
          <button
            v-for="item in group.items"
            :key="item.id"
            type="button"
            class="list-row sp-menu-item"
            role="menuitemradio"
            :aria-checked="item.id === scopeId"
            tabindex="-1"
            @click="chooseScope(item)"
          >
            <Icon v-if="item.id === 'favorites'" name="page-favorites" />
            <Icon v-else-if="item.kind === 'yours'" name="page-albums" />
            <Icon v-else-if="item.kind === 'all'" name="page-posts" />
            <Icon v-else name="page-boards" />
            <span>{{ item.label }}</span>
            <small v-if="item.size">{{ shortCount(item.size) }}</small>
          </button>
        </template>
        <button type="button" class="list-row sp-menu-item sp-manage" role="menuitem" tabindex="-1" @click="menu?.hidePopover()">Manage boards…</button>
      </div>
    </h2>

    <div class="sp-entry">
      <div class="tag-input on-light" :class="{ 'is-excluding': excludeNext }" style="view-transition-name: sp-field">
        <button
          class="button button-quiet button-icon exclude-toggle"
          type="button"
          aria-label="Exclude tags"
          data-tip="Add tags as excluded"
          :aria-pressed="excludeNext"
          @click="excludeNext = !excludeNext; field?.focus()"
        ><img :src="removeIcon" alt=""></button>
        <input
          ref="field"
          v-model="input"
          class="field-inner"
          type="text"
          role="combobox"
          aria-label="Add tag"
          aria-autocomplete="list"
          :aria-expanded="mode !== 'results'"
          :aria-controls="`${id}-list`"
          :aria-activedescendant="active >= 0 ? `${id}-option-${active}` : undefined"
          :placeholder="excludeNext ? 'Exclude tag...' : 'Add tag...'"
          autocomplete="off"
          autocapitalize="off"
          :spellcheck="false"
          :enterkeyhint="input.trim() ? 'done' : 'search'"
          @keydown="keydown"
        >
        <button
          v-if="!input"
          type="button"
          class="button button-quiet button-icon search-history"
          aria-label="Recent searches"
          data-tip="Recent searches"
          :aria-expanded="historyOpen"
          @mousedown.prevent
          @click="openHistory(!historyOpen)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 4v5h5m-5 0a9 9 0 1 1 .5 7m8.5-9v5l3 2" />
          </svg>
        </button>
        <button type="submit" class="button button-quiet button-icon search-submit" aria-label="Search" data-tip="Search">
          <svg width="36.7" height="36.7" viewBox="0 0 36.7077 36.7065" fill="none" aria-hidden="true">
            <path d="M28 24L23.514 19.506L28 24ZM26 13.5C26 15.7543 25.1045 17.9163 23.5104 19.5104C21.9163 21.1045 19.7543 22 17.5 22C15.2457 22 13.0837 21.1045 11.4896 19.5104C9.89553 17.9163 9 15.7543 9 13.5C9 11.2457 9.89553 9.08365 11.4896 7.48959C13.0837 5.89553 15.2457 5 17.5 5C19.7543 5 21.9163 5.89553 23.5104 7.48959C25.1045 9.08365 26 11.2457 26 13.5V13.5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <ul v-if="terms.length && mode !== 'history'" class="sp-terms" aria-label="Search tags">
      <li
        v-for="term in terms"
        :key="term"
        class="sp-term"
        :class="{ 'is-excluded': term.startsWith('-') }"
        :style="flying === term.replace(/^-/, '') ? { viewTransitionName: 'sp-fly' } : undefined"
      >
        <span class="sp-term-name" :class="`tag-${categories.get(term.replace(/^-/, '')) ?? 'general'}`">
          <span class="visually-hidden">{{ term.startsWith('-') ? 'not ' : '' }}</span>{{ displayTag(term.replace(/^-/, '')) }}
        </span>
        <span class="button-group">
          <button
            type="button"
            class="button button-quiet button-icon button-xs"
            :aria-label="`${term.startsWith('-') ? 'Include' : 'Exclude'} ${displayTag(term.replace(/^-/, ''))}`"
            :data-tip="term.startsWith('-') ? 'Include' : 'Exclude'"
            @click="toggleTerm(term)"
          ><TagGlyph :name="term.startsWith('-') ? 'add' : 'exclude'" /></button>
          <button
            type="button"
            class="button button-quiet button-icon button-xs"
            :aria-label="`Remove ${displayTag(term.replace(/^-/, ''))}`"
            data-tip="Remove"
            @click="removeTerm(term)"
          ><img :src="clearIcon" alt=""></button>
        </span>
      </li>
    </ul>

    <div v-if="terms.length && mode !== 'history'" class="sp-divider">
      <button v-if="terms.length > 1" type="button" class="button button-quiet button-xs" @click="clearTerms">Clear all</button>
    </div>

    <div v-if="mobile" v-thumb class="segmented sp-tabs" role="tablist" aria-label="Search options">
      <button type="button" role="tab" :aria-selected="tab === 'tags'" @click="tab = 'tags'"><img :src="tagIcon" alt=""> Tags</button>
      <button type="button" role="tab" :aria-selected="tab === 'criteria'" @click="tab = 'criteria'"><img :src="criteriaIcon" alt=""> Criteria</button>
      <button v-if="sortOptions.length" type="button" role="tab" :aria-selected="tab === 'sorting'" @click="tab = 'sorting'"><img :src="sortingIcon" alt=""> Sorting</button>
    </div>

    <section v-show="!mobile || tab === 'tags'" class="sp-region" :class="{ 'is-reversed': fieldBelow }" :aria-label="heading" style="view-transition-name: sp-list">
      <div ref="list" class="sp-scroll">
        <div class="sp-content">
          <p class="sp-heading tag-category-title" aria-hidden="true">{{ heading }}</p>
          <ul v-if="mode === 'history'" :id="`${id}-list`" class="sp-rows" role="listbox" aria-label="Recent searches">
            <li v-for="(item, index) in history" :key="index" role="presentation">
              <button
                :id="`${id}-option-${index}`"
                :data-index="index"
                type="button"
                class="list-row sp-row sp-past"
                role="option"
                tabindex="-1"
                :aria-selected="index === active"
                @mousedown.prevent
                @click="useHistory(item)"
              >
                <span class="sp-past-terms">
                  <span v-for="term in item.terms" :key="term" :class="{ 'is-excluded': term.startsWith('-') }">{{ displayTag(term.replace(/^-/, '')) }}</span>
                </span>
                <small>{{ scopes.find((s) => s.id === item.scope)?.label }} · {{ item.when }}</small>
              </button>
            </li>
          </ul>
          <template v-else>
            <ul
              v-for="group in groups"
              :id="mode === 'suggest' ? `${id}-list` : undefined"
              :key="group.key"
              class="sp-rows"
              :role="mode === 'suggest' ? 'listbox' : undefined"
              :aria-label="group.label"
            >
              <li v-if="mode === 'results'" class="sp-group tag-category-title" aria-hidden="true">{{ group.label }}</li>
              <li v-for="tag in group.tags" :key="tag.name" class="sp-row-wrap" :role="mode === 'suggest' ? 'presentation' : undefined">
                <button
                  :id="mode === 'suggest' ? `${id}-option-${options.indexOf(tag)}` : undefined"
                  :data-index="mode === 'suggest' ? options.indexOf(tag) : undefined"
                  type="button"
                  class="list-row sp-row"
                  :class="`tag-${tag.category}`"
                  :role="mode === 'suggest' ? 'option' : undefined"
                  :tabindex="mode === 'suggest' ? -1 : undefined"
                  :aria-selected="mode === 'suggest' ? options.indexOf(tag) === active : undefined"
                  :style="flying === tag.name ? { viewTransitionName: 'sp-fly' } : undefined"
                  @mousedown.prevent
                  @click="addTag(tag.name)"
                >
                  <span class="sp-name">{{ displayTag(tag.name) }}</span>
                  <span v-if="tag.count !== undefined" class="sp-count" :title="countTitle(tag)">{{ countLabel(tag) }}</span>
                </button>
                <span class="button-group sp-tools" aria-hidden="true">
                  <button type="button" class="button button-quiet button-icon button-xs" tabindex="-1" :aria-label="`Add ${displayTag(tag.name)}`" data-tip="Add" @mousedown.prevent @click="addTag(tag.name, false)"><TagGlyph name="add" /></button>
                  <button type="button" class="button button-quiet button-icon button-xs" tabindex="-1" :aria-label="`Exclude ${displayTag(tag.name)}`" data-tip="Exclude" @mousedown.prevent @click="addTag(tag.name, true)"><TagGlyph name="exclude" /></button>
                </span>
              </li>
            </ul>
            <p v-if="!groups.length" class="sp-empty">
              {{ mode === 'suggest' ? 'Nothing like that here. Enter adds it anyway.' : found.length ? 'Every result shares these tags.' : 'Tanaka couldn’t find anything.' }}
            </p>
          </template>
        </div>
      </div>
      <div v-if="reading && readingLeft > 0 && scope.kind === 'yours' && mode !== 'history'" class="sp-reading" role="status">
        <p><Loader /> Tanaka is reading the tags of {{ readingLeft }} favorites. Counts grow as she goes.</p>
        <progress :max="reading.total" :value="reading.done" :aria-label="`${reading.done} of ${reading.total} read`" />
      </div>
    </section>

    <div v-show="!mobile || tab === 'criteria'" class="sp-criteria">
      <span :id="`${id}-rating`" class="tag-category-title">Rating</span>
      <RatingPicker v-model="ratings" :labelledby="`${id}-rating`" />
    </div>
    <div v-if="sortOptions.length" v-show="!mobile || tab === 'sorting'" class="sp-sorting">
      <span :id="`${id}-sort`" class="tag-category-title">Sort by</span>
      <RadioList v-model="sort" size="s" :options="sortOptions" :labelledby="`${id}-sort`" />
    </div>
  </form>
</template>

<style scoped>
/* The column: the title, the field, the chosen tags, then one region that
   takes the rest of the height, and the criteria at the foot. */
.sp {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  min-height: 0;
  color: hsl(var(--neutral-light));
}
.sp > * { flex: none; }
.sp-title { order: 0; }
.sp-entry { order: 1; }
.sp-terms { order: 2; }
.sp-divider { order: 3; }
.sp-region { order: 4; flex: 1 1 0; min-height: 7rem; }
.sp-criteria { order: 6; }
.sp-sorting { order: 7; }

/* Browsing history: the field glides down above the criteria and the past
   searches open above it, newest nearest. */
.sp-history .sp-entry { order: 5; }

/* The phone sheet, bottom up: the region, the chosen tags, the tabs, the field. */
.sp-mobile .sp-title { order: 0; }
.sp-mobile .sp-region,
.sp-mobile .sp-criteria,
.sp-mobile .sp-sorting { order: 1; flex: 1 1 0; min-height: 0; }
.sp-mobile .sp-criteria,
.sp-mobile .sp-sorting { display: flex; flex-direction: column; justify-content: flex-end; gap: var(--space-2); }
.sp-mobile .sp-divider { order: 2; }
.sp-mobile .sp-terms { order: 3; }
.sp-mobile .sp-tabs { order: 4; }
.sp-mobile .sp-entry { order: 5; }

/* Title: the scope trigger, the panel's salmon heading. */
.sp-title {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}
.sp-scope {
  gap: var(--space-2);
  min-height: var(--size-m);
  /* the text lines up with the panel's edge, the shape hangs into the margin */
  margin-inline-start: calc(var(--inset-m) * -1);
  padding-inline: var(--inset-m);
  font: inherit;
}
.sp-scope .chevron {
  width: 0.75em;
  height: 0.75em;
  stroke: hsl(var(--link));
  fill: none;
  stroke-width: 2.6;
}
.sp-scope[aria-expanded='true'] .chevron { rotate: 180deg; }

.sp-menu {
  min-width: 15rem;
  max-height: min(28rem, 80dvh);
  margin: 0;
  padding: var(--space-2);
  overflow: auto;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-l);
}
@supports (position-area: block-end) {
  .sp-menu:not(.sp-mobile *) {
    inset: auto;
    position-area: block-end span-inline-end;
    position-try-fallbacks: flip-block;
    margin-block-start: var(--space-1);
  }
}
.sp-menu:popover-open { display: grid; gap: var(--space-1); }
.sp-menu-label { padding: var(--space-2) var(--inset-m) 0; }
.sp-menu-item {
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
}
.sp-menu-item .icon { width: 1.25em; height: 1.25em; flex: none; }
.sp-menu-item small { margin-inline-start: auto; color: hsl(var(--text-muted)); font-size: var(--type-meta); font-weight: 600; }
/* The current scope is marked with the sun, as the current place is. */
.sp-menu-item[aria-checked='true'] {
  background: linear-gradient(to bottom, hsl(var(--primary-light) / 22%), hsl(var(--primary-light) / 12%));
}
.sp-manage { margin-block-start: var(--space-2); color: hsl(var(--link)); }

/* The phone: the scope menu is a card from the bottom edge. */
.sp-mobile .sp-menu {
  position: fixed;
  inset: auto 0 0;
  width: 100%;
  max-width: none;
  max-height: 70dvh;
  box-sizing: border-box;
  padding: var(--space-3) var(--space-3) calc(var(--space-3) + env(safe-area-inset-bottom));
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: hsl(var(--surface-raised));
}
.sp-mobile .sp-menu-item { min-height: var(--size-l); }

/* The field, as TagSearch draws it */
.tag-input {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  min-height: 3rem;
  padding-inline: 2px;
  border-radius: calc(var(--size-l) / 2 + 2px);
  background: hsl(var(--neutral-light));
  color: hsl(var(--accent));
  box-shadow: 0 0.5rem 1rem rgb(0 0 0 / 40%);
}
.tag-input input { flex: 1; width: 0; }
.tag-input input::placeholder { color: inherit; }
.tag-input:has(> input:focus) { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.tag-input .button:focus-visible { outline-offset: -2px; }
.exclude-toggle { margin-inline-end: 0.35rem; }
.exclude-toggle img {
  width: 16.5px;
  height: 16.5px;
  filter: brightness(0) saturate(100%) invert(27%) sepia(24%) saturate(1800%) hue-rotate(320deg);
  opacity: 0.5;
  transition: opacity var(--dur-snap);
}
.exclude-toggle[aria-pressed='true'] img { opacity: 1; }
.is-excluding input { color: hsl(var(--primary-dark)); }
.search-history { color: hsl(var(--compl-background) / 55%); }
.search-history svg { width: 1.25rem; height: 1.25rem; }
.search-submit { color: hsl(var(--primary-dark)); }
.search-submit svg { width: 36.7px; height: 36.7px; scale: -1 1; translate: -2.3% 13.2%; }

/* The chosen tags: filled tokens, so they never read as the list's rows.
   An excluded one is hollow, dashed and struck through. */
.sp-terms {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.sp-term {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: var(--size-m);
  box-sizing: border-box;
  padding-inline: var(--inset-m) var(--space-1);
  border: 1.5px solid transparent;
  border-radius: 999px;
  background: var(--fill-tonal);
  font-size: var(--type-control-m);
  font-weight: 700;
}
.sp-term-name { min-width: 0; overflow-wrap: anywhere; }
.sp-term.is-excluded {
  background: transparent;
  border: 1.5px dashed hsl(var(--link) / 55%);
}
.sp-term.is-excluded .sp-term-name {
  color: hsl(var(--text-muted));
  text-decoration: line-through 1.5px hsl(var(--link));
}
.sp-term .button img { width: 0.85rem; height: 0.85rem; }

/* A thin line between what is chosen and what can be added, Clear all in it. */
.sp-divider {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--size-xs);
  margin-block: var(--space-1);
}
.sp-divider::before,
.sp-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: hsl(var(--line));
}
.sp-divider .button { color: hsl(var(--text-muted)); }

/* The region: it scrolls by itself, and its ends fade where there is more. */
.sp-region {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-height: 0;
}
@property --fade-start { syntax: '<length>'; inherits: false; initial-value: 0px; }
@property --fade-end { syntax: '<length>'; inherits: false; initial-value: 0px; }
.sp-scroll {
  --fade-size: 3rem;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scroll-padding-block: var(--fade-size);
  /* the rows' hover shapes keep their room inside the mask */
  margin-inline: calc(var(--space-2) * -1);
  padding-inline: var(--space-2);
  mask:
    linear-gradient(black, black) no-clip subtract,
    linear-gradient(to bottom, black, transparent) 0 0 / 100% var(--fade-start) no-repeat no-clip,
    linear-gradient(to bottom, transparent, black) 0 100% / 100% var(--fade-end) no-repeat no-clip;
  animation: sp-fade-start linear both, sp-fade-end linear both;
  animation-timeline: scroll(self block);
  animation-range: 0 var(--fade-size), calc(100% - var(--fade-size)) 100%;
}
@keyframes sp-fade-start { to { --fade-start: var(--fade-size); } }
@keyframes sp-fade-end { from { --fade-end: var(--fade-size); } }

/* Upward: the first item sits at the bottom, next to the field, and the
   list opens scrolled to it. */
.sp-region.is-reversed .sp-scroll { display: flex; flex-direction: column-reverse; }
.sp-region.is-reversed .sp-content { display: flex; flex-direction: column-reverse; }
.sp-region.is-reversed .sp-rows { flex-direction: column-reverse; }
.sp-region.is-reversed :is(.sp-group, .sp-heading) { order: 99; }
/* Its scroll starts at the bottom, so the fades trade ends. */
.sp-region.is-reversed .sp-scroll {
  mask:
    linear-gradient(black, black) no-clip subtract,
    linear-gradient(to top, black, transparent) 0 100% / 100% var(--fade-start) no-repeat no-clip,
    linear-gradient(to top, transparent, black) 0 0 / 100% var(--fade-end) no-repeat no-clip;
}

.sp-content { display: grid; gap: var(--space-3); padding-block: var(--space-1); }
.sp-heading { margin: 0; padding-inline: var(--inset-m); }
.sp-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.sp-group { padding: 0 var(--inset-m); font-size: 0.65rem; opacity: 0.8; }
.sp-row-wrap { position: relative; }
.sp-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--size-s);
  padding: 0.35rem var(--inset-m);
  border: 0;
  border-radius: calc(var(--radius-m) - var(--space-2));
  font-size: var(--type-control-m);
  font-weight: 700;
  text-align: start;
}
.sp-name { min-width: 0; overflow-wrap: anywhere; }
.sp-count {
  flex: none;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Add and exclude on hover, where a pointer can aim; a tap adds, and the
   field's exclude toggle turns a tap into excluding. */
.sp-tools {
  position: absolute;
  inset-block: 0;
  inset-inline-end: var(--space-1);
  display: flex;
  align-items: center;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}
@media (hover: hover) and (pointer: fine) {
  .sp-row-wrap:hover .sp-tools { opacity: 1; pointer-events: auto; }
  .sp-row-wrap:hover .sp-count { opacity: 0; }
}
.sp-tools .button { color: hsl(var(--neutral-light)); }

.sp-past { flex-direction: column; align-items: stretch; gap: 0; }
.sp-past-terms { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); }
.sp-past-terms .is-excluded { text-decoration: line-through 1.5px hsl(var(--link)); color: hsl(var(--text-muted)); }
.sp-past small { color: hsl(var(--text-muted)); font-size: var(--type-meta); font-weight: 600; }
.sp-empty { margin: 0; padding-inline: var(--inset-m); color: hsl(var(--text-muted)); font-size: var(--type-meta); }

/* Under the fade: how far the tag reading got. */
.sp-reading {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
.sp-reading p { display: flex; align-items: center; gap: var(--space-2); margin: 0; }
.sp-reading .loader { --loader-size: 1.5rem; flex: none; color: hsl(var(--primary-light)); }
.sp-reading progress {
  width: 100%;
  height: 0.35rem;
  border: 0;
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  overflow: hidden;
  appearance: none;
}
.sp-reading progress::-webkit-progress-bar { background: transparent; }
.sp-reading progress::-webkit-progress-value { background: linear-gradient(to bottom, var(--g-top), var(--g-bot)); border-radius: 999px; }
.sp-reading progress::-moz-progress-bar { background: linear-gradient(to bottom, var(--g-top), var(--g-bot)); border-radius: 999px; }

.sp-criteria,
.sp-sorting { display: grid; gap: var(--space-2); }
.sp-criteria:not(.sp-mobile *) { padding-block-start: var(--space-3); border-block-start: 1px solid hsl(var(--line)); }

.sp-tabs img { width: 1rem; height: 1rem; }
</style>

<style>
/* The panel's view transitions: the field glides and a chosen tag flies
   into the terms, on the glide token. Scoped to the prototype's runs. */
html.sp-vt::view-transition-group(*) {
  animation-duration: var(--dur-glide);
  animation-timing-function: var(--ease-out-soft);
}
html.sp-vt::view-transition-old(root),
html.sp-vt::view-transition-new(root) { animation: none; }
</style>
