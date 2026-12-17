<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import RatingPicker from '@/components/ratingPicker.vue'
import TagGlyph from '@/components/tagGlyph.vue'
import { displayTag, type SearchRating } from '@/modules/searchQuery'
import { reduceMotion } from '@/modules/interfaceSettings'
import clearIcon from '@/assets/search/clear.svg'
import removeIcon from '@/assets/search/remove.svg'
import tagIcon from '@/assets/search/tag.svg'
import criteriaIcon from '@/assets/search/criteria.svg'
import {
  categories, criteriaFor, criterionDef, history, isSet, readMetatag, resultTags, scopes, shortCount, suggestions,
  type Criterion, type CriterionDef, type FakePost, type ListTag, type PastSearch, type Scope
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
const criteria = defineModel<Criterion[]>('criteria', { required: true })
const emit = defineEmits<{ close: [] }>()

const id = useId()
const scope = computed(() => scopes.find((item) => item.id === scopeId.value) ?? scopes[0])
const input = ref('')
const excludeNext = ref(false)
const historyOpen = ref(false)
const active = ref(-1)
const tab = ref<'tags' | 'filters'>('tags')
const field = ref<HTMLInputElement>()
const termList = ref<HTMLElement>()
/** The chosen tag that has the focus, for the roving tab stop. */
const termFocus = ref(0)
const list = ref<HTMLElement>()
/** Which of the panel's menus is open: the scope, the order or adding a criterion. */
const openMenu = ref<'scope' | 'sort' | 'add'>()
/** An anchor name per instance, for the menus' CSS anchor positioning. */
const anchor = `--sp${id.replace(/[^a-z0-9]/gi, '')}`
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

/** A metatag being typed (width:>=1920, order:score), offered as a criterion. */
const metatag = computed(() => mode.value === 'suggest' ? readMetatag(input.value, scope.value) : undefined)
type MetaOption = NonNullable<ReturnType<typeof readMetatag>>

/** The options in their own order, the one next to the field first. */
const options = computed<(ListTag | PastSearch | MetaOption)[]>(() => mode.value === 'history'
  ? history
  : [...(metatag.value ? [metatag.value] : []), ...groups.value.flatMap((group) => group.tags)])

type Entry =
  | { kind: 'label'; key: string; text: string }
  | { kind: 'tag'; key: string; tag: ListTag; index: number }
  | { kind: 'past'; key: string; item: PastSearch; index: number }
  | { kind: 'meta'; key: string; option: MetaOption; index: number }

/** What the region draws, top to bottom. Where the field is below, the
    groups and their rows run upward, each group's label above its rows. */
const entries = computed<Entry[]>(() => {
  const rows: Entry[] = []
  if (mode.value === 'history') {
    const past = history.map((item, index) => ({ kind: 'past' as const, key: `past-${index}`, item, index }))
    return fieldBelow.value ? past.reverse() : past
  }
  let index = 0
  if (metatag.value) rows.push({ kind: 'meta', key: 'meta', option: metatag.value, index: index++ })
  const blocks = groups.value.map((group) => {
    const block: Entry[] = group.tags.map((tag) => ({ kind: 'tag' as const, key: tag.name, tag, index: index++ }))
    if (fieldBelow.value) block.reverse()
    return mode.value === 'results' ? [{ kind: 'label' as const, key: `label-${group.key}`, text: group.label }, ...block] : block
  })
  if (fieldBelow.value) blocks.reverse()
  const tags = blocks.flat()
  return fieldBelow.value ? [...tags, ...rows] : [...rows, ...tags]
})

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
  const chosen = options.value[active.value]
  if (mode.value === 'history' && chosen) return useHistory(chosen as PastSearch)
  if (chosen && 'label' in chosen) return applyMetatag(chosen)
  if (chosen) return addTag((chosen as ListTag).name)
  if (typed) {
    const exclude = typed.startsWith('-') || excludeNext.value
    return addTag(typed.replace(/^-/, '').replace(/_/g, ' '), exclude)
  }
  if (props.mobile) emit('close')
}

// The arrows walk away from the field and back: through the chosen tags
// (when nothing is typed), then the list's options. Away is down on the
// desktop column and up where the field is below the list.
const away = computed(() => fieldBelow.value ? 'ArrowUp' : 'ArrowDown')
const back = computed(() => fieldBelow.value ? 'ArrowDown' : 'ArrowUp')
/** The chosen tags in walking order, the one next to the field first. */
const walkTerms = computed(() => mode.value === 'results' ? (props.mobile ? [...terms.value].reverse() : terms.value) : [])

function focusTerm(term: string | undefined) {
  if (term === undefined) return field.value?.focus()
  termFocus.value = terms.value.indexOf(term)
  active.value = -1
  void nextTick(() => termList.value?.querySelectorAll<HTMLElement>('.sp-term')[termFocus.value]?.focus())
}

function keydown(event: KeyboardEvent) {
  if (event.isComposing) return
  const items = options.value.length
  if (event.key === 'ArrowUp' && !props.mobile && mode.value === 'results' && !input.value && active.value < 0) {
    event.preventDefault()
    openHistory(true)
  } else if (event.key === away.value) {
    event.preventDefault()
    if (active.value < 0 && walkTerms.value.length) focusTerm(walkTerms.value[0])
    else if (items) active.value = Math.min(items - 1, active.value + 1)
  } else if (event.key === back.value && active.value >= 0) {
    event.preventDefault()
    if (active.value === 0 && walkTerms.value.length) focusTerm(walkTerms.value[walkTerms.value.length - 1])
    else active.value -= 1
  } else if (event.key === back.value && mode.value === 'history') {
    event.preventDefault()
    openHistory(false)
  } else if (event.key === 'Escape' && (mode.value !== 'results' || active.value >= 0)) {
    event.preventDefault()
    event.stopPropagation()
    if (historyOpen.value) openHistory(false)
    else if (input.value) input.value = ''
    else active.value = -1
  } else if (event.key === 'Backspace' && !input.value && terms.value.length && !historyOpen.value) {
    removeTerm(terms.value[terms.value.length - 1])
  }
}

// On a chosen tag: the arrows walk on, Delete removes it, E excludes or
// includes it, Enter takes it back into the field to edit, Escape returns.
function termKeydown(event: KeyboardEvent, term: string) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.target !== event.currentTarget) return
  const order = walkTerms.value
  const at = order.indexOf(term)
  if (event.key === away.value) {
    event.preventDefault()
    if (at < order.length - 1) focusTerm(order[at + 1])
    else if (options.value.length) {
      field.value?.focus()
      active.value = 0
    }
  } else if (event.key === back.value) {
    event.preventDefault()
    focusTerm(at > 0 ? order[at - 1] : undefined)
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    const next = order[at + 1] ?? order[at - 1]
    removeTerm(term)
    focusTerm(next)
  } else if (event.key === 'e' || event.key === 'E') {
    event.preventDefault()
    const flipped = term.startsWith('-') ? term.slice(1) : '-' + term
    toggleTerm(term)
    focusTerm(flipped)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    terms.value = terms.value.filter((item) => item !== term)
    excludeNext.value = term.startsWith('-')
    input.value = displayTag(term.replace(/^-/, ''))
    field.value?.focus()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    field.value?.focus()
  }
}

watch(input, () => { active.value = input.value.trim() ? 0 : -1 })
/** Scrolls the list to its first item, next to the field: the top, or the bottom where the field is below. */
function settle() {
  void nextTick(() => {
    const element = list.value
    if (element) element.scrollTop = fieldBelow.value ? element.scrollHeight : 0
  })
}
watch([terms, scopeId, () => mode.value, () => props.found, tab], settle)
/**
 * Scrolls a list just enough to show an item clear of its fades. Only that
 * list moves: scrollIntoView would scroll the page and the column too.
 */
function reveal(container: HTMLElement | undefined, item: Element | null | undefined) {
  if (!container || !item) return
  const fade = parseFloat(getComputedStyle(container).getPropertyValue('--fade-size')) * 16 || 0
  const box = container.getBoundingClientRect()
  const rect = item.getBoundingClientRect()
  if (rect.top < box.top + fade) container.scrollTop -= box.top + fade - rect.top
  else if (rect.bottom > box.bottom - fade) container.scrollTop += rect.bottom - (box.bottom - fade)
}

watch(active, async (index) => {
  await nextTick()
  reveal(list.value, list.value?.querySelector(`[data-index="${index}"]`))
})

// The menus: popovers anchored to the line that holds their trigger (not
// the trigger, which shrinks when pressed and would carry the menu along),
// cards from the bottom edge on the phone. Triggers open them through
// popovertarget, so a second click closes them.
function placeMenu(event: Event) {
  const element = event.currentTarget as HTMLElement
  if ((event as ToggleEvent).newState !== 'open' || props.mobile || CSS.supports('position-area: block-end')) return
  const line = element.parentElement?.getBoundingClientRect()
  const inset = parseFloat(getComputedStyle(element).marginInlineStart) || 0
  if (line) {
    element.style.top = `${line.bottom + 4}px`
    element.style.left = `${line.left + inset}px`
  }
}

function closeMenu(name: 'scope' | 'sort' | 'add') {
  document.getElementById(`${id}-${name}`)?.hidePopover()
}

function chooseScope(item: Scope) {
  closeMenu('scope')
  if (item.id === scopeId.value) return
  void morph(() => { scopeId.value = item.id })
}

function menuKeydown(event: KeyboardEvent) {
  const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role^="menuitem"]')]
  const index = items.indexOf(document.activeElement as HTMLElement)
  const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined
  if (next === undefined) return
  event.preventDefault()
  items[(next + items.length) % items.length]?.focus()
}

function menuToggled(event: Event, name: 'scope' | 'sort' | 'add') {
  const open = (event as ToggleEvent).newState === 'open'
  if (open) openMenu.value = name
  else if (openMenu.value === name) openMenu.value = undefined
  const element = event.currentTarget as HTMLElement
  if (open) void nextTick(() => (element.querySelector<HTMLElement>('[aria-checked="true"]') ?? element.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus())
}

const sortLabel = computed(() => sortOptions.value.find((option) => option.value === sort.value)?.label ?? 'Newest')

// Criteria: rows the user added, each a small form for one metatag. Only
// the ones in use show; the rest wait in the Add criterion menu.
const criteriaList = ref<HTMLElement>()
const available = computed(() => criteriaFor(scope.value))
const addGroups = computed(() => {
  const groups = new Map<string, CriterionDef[]>()
  for (const def of available.value) {
    if (criteria.value.some((criterion) => criterion.id === def.id)) continue
    groups.set(def.group, [...(groups.get(def.group) ?? []), def])
  }
  return [...groups].map(([label, items]) => ({ label, items }))
})
const defaultRatings = computed<SearchRating[]>(() => scope.value.kind === 'yours' ? ['safe', 'sensitive', 'questionable', 'explicit'] : ['safe', 'sensitive'])
/** Filters that narrow the results beyond the scope's defaults, for the phone's tab. */
const filterCount = computed(() => criteria.value.filter(isSet).length
  + (ratings.value.length === defaultRatings.value.length && ratings.value.every((rating) => defaultRatings.value.includes(rating)) ? 0 : 1))

function focusCriterion(criterionId: string) {
  void nextTick(() => {
    const row = criteriaList.value?.querySelector<HTMLElement>(`[data-criterion="${criterionId}"]`)
    reveal(criteriaList.value, row)
    row?.querySelector<HTMLElement>('input, [role="radio"]')?.focus({ preventScroll: true })
  })
}

function addCriterion(def: CriterionDef) {
  closeMenu('add')
  criteria.value = [...criteria.value, { id: def.id, value: def.editor === 'min' ? [''] : [] }]
  focusCriterion(def.id)
}

function removeCriterion(criterionId: string) {
  criteria.value = criteria.value.filter((criterion) => criterion.id !== criterionId)
}

function setMin(criterionId: string, value: string) {
  criteria.value = criteria.value.map((criterion) => criterion.id === criterionId ? { ...criterion, value: [value] } : criterion)
}

function toggleChoice(criterion: Criterion, value: string) {
  const multiple = criterionDef(criterion.id).multiple
  const on = criterion.value.includes(value)
  const next = multiple ? (on ? criterion.value.filter((item) => item !== value) : [...criterion.value, value]) : [value]
  criteria.value = criteria.value.map((item) => item.id === criterion.id ? { ...item, value: next } : item)
}

function segmentKeydown(event: KeyboardEvent) {
  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  event.preventDefault()
  const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  const next = buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + step + buttons.length) % buttons.length]
  next?.focus()
  next?.click()
}

function applyMetatag(option: MetaOption) {
  input.value = ''
  if (option.sort) sort.value = option.sort
  const criterion = option.criterion
  if (!criterion) return
  criteria.value = [...criteria.value.filter((item) => item.id !== criterion.id), criterion]
  void nextTick(() => reveal(criteriaList.value, criteriaList.value?.querySelector(`[data-criterion="${criterion.id}"]`)))
}

// A scope keeps only the criteria it can search.
watch(scopeId, () => {
  const ids = available.value.map((def) => def.id)
  criteria.value = criteria.value.filter((criterion) => ids.includes(criterion.id))
})

const scopeGroups = computed(() => [
  { label: '', items: scopes.filter((item) => item.kind === 'all') },
  { label: 'Yours', items: scopes.filter((item) => item.kind === 'yours') },
  { label: 'Boards', items: scopes.filter((item) => item.kind === 'board') }
])

const readingLeft = computed(() => props.reading ? props.reading.total - props.reading.done : 0)

onMounted(() => {
  if (!props.mobile) field.value?.focus({ preventScroll: true })
  settle()
})
defineExpose({ focus: () => { field.value?.focus(); settle() } })
</script>

<template>
  <form
    class="sp tag-search"
    :class="{ 'sp-mobile': mobile, 'sp-history': mode === 'history', [`sp-tab-${tab}`]: mobile }"
    role="search"
    @submit.prevent="submit"
  >
    <!-- The menu anchors to the heading, not the button: the button shrinks
         when pressed, and an anchor's transform would carry the menu along. -->
    <h2 class="sp-title" :style="{ anchorName: `${anchor}-scope` }">
      <button
        type="button"
        class="button button-quiet sp-scope grad-type"
        aria-haspopup="menu"
        :aria-expanded="openMenu === 'scope'"
        :popovertarget="`${id}-scope`"
      >
        {{ scope.label }}
        <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <div
        :id="`${id}-scope`"
        popover="auto"
        class="sp-menu glass-rim"
        role="menu"
        aria-label="Search in"
        :style="{ positionAnchor: `${anchor}-scope` }"
        @beforetoggle="placeMenu"
        @toggle="menuToggled($event, 'scope')"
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
        <button type="button" class="list-row sp-menu-item sp-manage" role="menuitem" tabindex="-1" @click="closeMenu('scope')">Manage boards…</button>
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
          aria-expanded="true"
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

    <p :id="`${id}-term-keys`" class="visually-hidden">Delete removes the tag. E excludes or includes it. Enter edits it.</p>
    <ul v-if="terms.length && mode !== 'history'" ref="termList" class="sp-terms" aria-label="Search tags">
      <li
        v-for="(term, index) in terms"
        :key="term.replace(/^-/, '')"
        class="sp-term"
        :class="{ 'is-excluded': term.startsWith('-') }"
        :tabindex="index === Math.min(termFocus, terms.length - 1) ? 0 : -1"
        :aria-label="(term.startsWith('-') ? 'not ' : '') + displayTag(term.replace(/^-/, ''))"
        :aria-describedby="`${id}-term-keys`"
        aria-keyshortcuts="Delete Backspace E Enter"
        @focus="termFocus = index"
        @keydown="termKeydown($event, term)"
        :style="flying === term.replace(/^-/, '') ? { viewTransitionName: 'sp-fly' } : undefined"
      >
        <span class="sp-term-name" :class="`tag-${categories.get(term.replace(/^-/, '')) ?? 'general'}`">
          <span class="visually-hidden">{{ term.startsWith('-') ? 'not ' : '' }}</span>{{ displayTag(term.replace(/^-/, '')) }}
        </span>
        <span class="sp-term-tools">
          <button
            type="button"
            tabindex="-1"
            class="button button-quiet button-icon"
            :class="mobile ? 'button-m' : 'button-s'"
            :aria-label="`${term.startsWith('-') ? 'Include' : 'Exclude'} ${displayTag(term.replace(/^-/, ''))}`"
            :data-tip="term.startsWith('-') ? 'Include' : 'Exclude'"
            @click="toggleTerm(term)"
          ><TagGlyph :name="term.startsWith('-') ? 'add' : 'exclude'" /></button>
          <button
            type="button"
            tabindex="-1"
            class="button button-quiet button-icon"
            :class="mobile ? 'button-m' : 'button-s'"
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
      <button type="button" role="tab" :aria-selected="tab === 'filters'" @click="tab = 'filters'">
        <img :src="criteriaIcon" alt=""> Filters<span v-if="filterCount" class="sp-tab-count" :aria-label="`, ${filterCount} on`">{{ filterCount }}</span>
      </button>
    </div>

    <section v-show="!mobile || tab === 'tags'" class="sp-region" :aria-label="heading" style="view-transition-name: sp-list">
      <div ref="list" class="sp-scroll">
        <p class="sp-heading tag-category-title" aria-hidden="true">{{ heading }}</p>
        <ul :id="`${id}-list`" class="sp-rows" role="listbox" :aria-label="heading">
          <template v-for="entry in entries" :key="entry.key">
            <li v-if="entry.kind === 'label'" class="sp-group tag-category-title" role="presentation" aria-hidden="true">{{ entry.text }}</li>
            <li v-else-if="entry.kind === 'meta'" role="presentation">
              <button
                :id="`${id}-option-${entry.index}`"
                :data-index="entry.index"
                type="button"
                class="list-row sp-row sp-meta"
                role="option"
                tabindex="-1"
                :aria-selected="entry.index === active"
                @mousedown.prevent
                @click="applyMetatag(entry.option)"
              >
                <span class="sp-name"><TagGlyph name="add" /> {{ entry.option.sort ? entry.option.label : `Add criterion: ${entry.option.label}` }}</span>
              </button>
            </li>
            <li v-else-if="entry.kind === 'past'" role="presentation">
              <button
                :id="`${id}-option-${entry.index}`"
                :data-index="entry.index"
                type="button"
                class="list-row sp-row sp-past"
                role="option"
                tabindex="-1"
                :aria-selected="entry.index === active"
                @mousedown.prevent
                @click="useHistory(entry.item)"
              >
                <span class="sp-past-terms">
                  <span v-for="term in entry.item.terms" :key="term" :class="{ 'is-excluded': term.startsWith('-') }">{{ displayTag(term.replace(/^-/, '')) }}</span>
                </span>
                <small>{{ scopes.find((s) => s.id === entry.item.scope)?.label }} · {{ entry.item.when }}</small>
              </button>
            </li>
            <li v-else class="sp-row-wrap" role="presentation">
              <button
                :id="`${id}-option-${entry.index}`"
                :data-index="entry.index"
                type="button"
                class="list-row sp-row"
                :class="`tag-${entry.tag.category}`"
                role="option"
                tabindex="-1"
                :aria-selected="entry.index === active"
                :style="flying === entry.tag.name ? { viewTransitionName: 'sp-fly' } : undefined"
                @mousedown.prevent
                @click="addTag(entry.tag.name)"
              >
                <span class="sp-name">{{ displayTag(entry.tag.name) }}</span>
                <span v-if="entry.tag.count !== undefined" class="sp-count" :title="countTitle(entry.tag)">{{ countLabel(entry.tag) }}</span>
              </button>
              <span class="button-group sp-tools" aria-hidden="true">
                <button type="button" class="button button-quiet button-icon button-xs" tabindex="-1" data-tip="Add" @mousedown.prevent @click="addTag(entry.tag.name, false)"><TagGlyph name="add" /></button>
                <button type="button" class="button button-quiet button-icon button-xs" tabindex="-1" data-tip="Exclude" @mousedown.prevent @click="addTag(entry.tag.name, true)"><TagGlyph name="exclude" /></button>
              </span>
            </li>
          </template>
        </ul>
        <p v-if="!entries.length" class="sp-empty">
          {{ mode === 'suggest' ? 'Nothing like that here. Enter adds it anyway.' : found.length ? 'Every result shares these tags.' : 'Tanaka couldn’t find anything.' }}
        </p>
      </div>
      <div v-if="reading && readingLeft > 0 && scope.kind === 'yours' && mode !== 'history'" class="sp-reading" role="status">
        <p><Loader /> Tanaka is reading the tags of {{ readingLeft }} favorites. Counts grow as she goes.</p>
        <progress :max="reading.total" :value="reading.done" :aria-label="`${reading.done} of ${reading.total} read`" />
      </div>
    </section>

    <div v-show="!mobile || tab === 'filters'" class="sp-filters">
      <div class="sp-rating">
        <span :id="`${id}-rating`" class="tag-category-title">Rating</span>
        <RatingPicker v-model="ratings" :labelledby="`${id}-rating`" />
      </div>

      <div v-if="sortOptions.length" class="sp-line" :style="{ anchorName: `${anchor}-sort` }">
        <span :id="`${id}-sort-label`" class="sp-line-label">Sort by</span>
        <button
          type="button"
          class="trigger trigger-s sp-sort"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'sort'"
          :aria-labelledby="`${id}-sort-label ${id}-sort-value`"
          :popovertarget="`${id}-sort`"
        >
          <span :id="`${id}-sort-value`">{{ sortLabel }}</span>
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <div
          :id="`${id}-sort`"
          popover="auto"
          class="sp-menu sp-menu-end glass-rim"
          role="menu"
          aria-label="Sort by"
          :style="{ positionAnchor: `${anchor}-sort` }"
          @beforetoggle="placeMenu"
          @toggle="menuToggled($event, 'sort')"
          @keydown="menuKeydown"
        >
          <button
            v-for="option in sortOptions"
            :key="option.value"
            type="button"
            class="list-row sp-menu-item"
            role="menuitemradio"
            tabindex="-1"
            :aria-checked="option.value === sort"
            @click="sort = option.value; closeMenu('sort')"
          >{{ option.label }}</button>
        </div>
      </div>

      <ul v-if="criteria.length" ref="criteriaList" class="sp-criteria" aria-label="Criteria">
        <li v-for="criterion in criteria" :key="criterion.id" class="sp-criterion" :class="{ 'is-unset': !isSet(criterion) }" :data-criterion="criterion.id">
          <span class="sp-criterion-label">{{ criterionDef(criterion.id).label }}</span>
          <span v-if="criterionDef(criterion.id).editor === 'min'" class="sp-min">
            <span aria-hidden="true">≥</span>
            <input
              type="number"
              inputmode="numeric"
              min="0"
              placeholder="Any"
              :value="criterion.value[0]"
              :aria-label="`Minimum ${criterionDef(criterion.id).label.toLowerCase()}`"
              @input="setMin(criterion.id, ($event.target as HTMLInputElement).value)"
            >
            <span v-if="criterionDef(criterion.id).unit" aria-hidden="true">{{ criterionDef(criterion.id).unit }}</span>
          </span>
          <!-- Any of several: chips that check on and off, each with a small
               checkbox at its start, so they read apart from plain chips. -->
          <span v-else-if="criterionDef(criterion.id).multiple" class="sp-choices" role="group" :aria-label="criterionDef(criterion.id).label">
            <label v-for="choice in criterionDef(criterion.id).choices" :key="choice.value" class="chip sp-check-chip">
              <input type="checkbox" :checked="criterion.value.includes(choice.value)" @change="toggleChoice(criterion, choice.value)">
              {{ choice.label }}
            </label>
          </span>
          <!-- One of several: the segmented selector with its sliding thumb. -->
          <div
            v-else
            v-thumb
            class="segmented segmented-s sp-segments"
            role="radiogroup"
            :aria-label="criterionDef(criterion.id).label"
            @keydown="segmentKeydown"
          >
            <button
              v-for="choice in criterionDef(criterion.id).choices"
              :key="choice.value"
              type="button"
              role="radio"
              :aria-checked="criterion.value.includes(choice.value)"
              :tabindex="criterion.value.includes(choice.value) || (!isSet(criterion) && choice === criterionDef(criterion.id).choices?.[0]) ? 0 : -1"
              @click="toggleChoice(criterion, choice.value)"
            >{{ choice.label }}</button>
          </div>
          <button
            type="button"
            class="button button-quiet button-icon button-s sp-criterion-remove"
            :aria-label="`Remove ${criterionDef(criterion.id).label.toLowerCase()}`"
            data-tip="Remove"
            @click="removeCriterion(criterion.id)"
          ><img :src="clearIcon" alt=""></button>
        </li>
      </ul>

      <div v-if="addGroups.length" class="sp-add" :style="{ anchorName: `${anchor}-add` }">
        <button
          type="button"
          class="button button-quiet button-s button-hang sp-add-button"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'add'"
          :popovertarget="`${id}-add`"
        ><TagGlyph name="add" /> Add criterion</button>
        <div
          :id="`${id}-add`"
          popover="auto"
          class="sp-menu glass-rim"
          role="menu"
          aria-label="Add criterion"
          :style="{ positionAnchor: `${anchor}-add` }"
          @beforetoggle="placeMenu"
          @toggle="menuToggled($event, 'add')"
          @keydown="menuKeydown"
        >
          <template v-for="group in addGroups" :key="group.label">
            <p class="tag-category-title sp-menu-label" aria-hidden="true">{{ group.label }}</p>
            <button
              v-for="def in group.items"
              :key="def.id"
              type="button"
              class="list-row sp-menu-item"
              role="menuitem"
              tabindex="-1"
              @click="addCriterion(def)"
            >{{ def.label }}</button>
          </template>
        </div>
      </div>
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
.sp-region { order: 4; flex: 1 1 0; }
.sp-filters { order: 6; }

/* Browsing history: the field glides down above the criteria and the past
   searches open above it, newest nearest. */
.sp-history .sp-entry { order: 5; }

/* The phone sheet, bottom up: the region, the chosen tags, the tabs, the field. */
.sp-mobile .sp-title { order: 0; }
.sp-mobile .sp-region,
.sp-mobile .sp-filters { order: 1; flex: 1 1 0; }
/* Filters sit at the bottom, next to the tabs; the criteria scroll when they outgrow it. */
.sp-mobile .sp-filters { display: flex; flex-direction: column; justify-content: flex-end; min-height: 0; padding: 0; border: 0; }
.sp-mobile .sp-filters { max-height: none; }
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
    /* lines up with the trigger's shape, which hangs into the margin */
    margin-inline-start: calc(var(--inset-m) * -1);
  }
  /* The order's menu opens from the end of its line, under its trigger. */
  .sp-menu-end:not(.sp-mobile *) {
    position-area: block-end span-inline-start;
    margin-inline-start: 0;
  }
}
.sp-menu:popover-open { display: grid; gap: var(--space-1); }

/* Entry and exit, as PopTransition draws popouts: it grows from the title
   on the spring and leaves quickly, shrinking back. The phone's card slides
   up from the bottom edge instead. Closing keeps it shown (display, overlay)
   until it has left; the starting style is in the unscoped block below. */
.sp-menu {
  transform-origin: 0 0;
  transition:
    opacity 200ms cubic-bezier(0.55, 0.085, 0.68, 0.53),
    scale 200ms cubic-bezier(0.55, 0.085, 0.68, 0.53),
    translate 200ms cubic-bezier(0.55, 0.085, 0.68, 0.53),
    display 200ms allow-discrete,
    overlay 200ms allow-discrete;
}
.sp-menu:not(:popover-open) { opacity: 0; scale: 0.5; }
.sp-menu:popover-open {
  transition:
    opacity 400ms var(--ease-out-soft),
    scale var(--dur-spring) var(--ease-spring),
    translate var(--dur-glide) var(--ease-out-soft),
    display 400ms allow-discrete,
    overlay 400ms allow-discrete;
}
.sp-mobile .sp-menu:not(:popover-open) { opacity: 1; scale: none; translate: 0 100%; }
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
  /* iOS paints button text in its system blue unless told otherwise. */
  color: inherit;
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
  --sp-term-gap: calc((var(--size-m) - var(--size-s)) / 2);
  min-height: var(--size-m);
  box-sizing: border-box;
  padding-inline: var(--inset-m) var(--sp-term-gap);
  border-radius: 999px;
  background: var(--fill-tonal);
  font-size: var(--type-control-m);
  font-weight: 700;
}
.sp-term-name { min-width: 0; overflow-wrap: anywhere; }
.sp-term:focus-visible { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
/* Excluded: the wine tint of a toggle that is on, the name struck and faded. */
.sp-term.is-excluded { background: var(--fill-tint); }
/* Include or exclude, and remove: the same size, apart, each its own target. */
.sp-term-tools { display: flex; gap: var(--space-2); }
.sp-term .button img { width: 1.1em; height: 1.1em; }
.sp-term .button .tag-glyph { width: 1.27em; height: 1.27em; }
.sp-mobile .sp-term { --sp-term-gap: calc((var(--size-l) - var(--size-m)) / 2); min-height: var(--size-l); }
.sp-term.is-excluded .sp-term-name {
  color: hsl(var(--text-muted));
  text-decoration: line-through 1.5px hsl(var(--link));
}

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
}
@property --fade-start { syntax: '<length>'; inherits: false; initial-value: 0px; }
@property --fade-end { syntax: '<length>'; inherits: false; initial-value: 0px; }
.sp-scroll {
  --fade-size: 3rem;
  /* No height of its own beyond room for a few rows, so the region never
     grows with the list and the card under it never pushes it shut. */
  flex: 1 1 auto;
  height: 0;
  min-height: 5rem;
  padding-block: var(--space-1);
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

.sp-heading { margin: 0 0 var(--space-2); padding-inline: var(--inset-m); }
.sp-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.sp-group { padding: var(--space-3) var(--inset-m) 0; font-size: 0.65rem; opacity: 0.8; }
.sp-group:first-child { padding-block-start: 0; }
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

.sp-past { flex-direction: column; align-items: stretch; gap: 0; color: inherit; }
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

.sp-filters {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  /* At most half the panel, so the tags keep the other half; inside it
     only the criteria shrink, and scroll. */
  box-sizing: border-box;
  max-height: 50%;
  min-height: 0;
  padding-block-start: var(--space-3);
  border-block-start: 1px solid hsl(var(--line));
}
.sp-rating { display: grid; gap: var(--space-2); }

/* Sort by: one line, its menu from the trigger. */
.sp-line { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.sp-line-label { color: hsl(var(--text-muted)); font-size: var(--type-meta); font-weight: 600; }
.sp-sort { gap: var(--space-1); font: inherit; font-size: var(--type-control-s); font-weight: 700; }
.sp-sort .chevron { width: 1em; height: 1em; fill: none; stroke: currentColor; stroke-width: 2.4; }
.sp-sort[aria-expanded='true'] .chevron { rotate: 180deg; }

/* The criteria in use: a list capped in height that scrolls, fading at its
   ends like the tag list, so many criteria never push the tags shut. */
.sp-criteria {
  --fade-size: 2rem;
  display: grid;
  gap: var(--space-2);
  flex: 0 1 auto;
  min-height: 0;
  margin: 0 calc(var(--space-2) * -1);
  padding: var(--space-1) var(--space-2);
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  mask:
    linear-gradient(black, black) no-clip subtract,
    linear-gradient(to bottom, black, transparent) 0 0 / 100% var(--fade-start) no-repeat no-clip,
    linear-gradient(to bottom, transparent, black) 0 100% / 100% var(--fade-end) no-repeat no-clip;
  animation: sp-fade-start linear both, sp-fade-end linear both;
  animation-timeline: scroll(self block);
  animation-range: 0 var(--fade-size), calc(100% - var(--fade-size)) 100%;
}
.sp-criterion {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  column-gap: var(--space-2);
  row-gap: var(--space-1);
  font-size: var(--type-control-m);
  font-weight: 700;
}
.sp-criterion-label { grid-column: 1; }
.sp-criterion-remove { grid-column: 3; grid-row: 1; }
.sp-criterion-remove img { width: 1.1em; height: 1.1em; }
.sp-criterion.is-unset .sp-criterion-label { color: hsl(var(--text-muted)); }
.sp-min { grid-column: 2; display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1); color: hsl(var(--text-muted)); font-weight: 600; }
.sp-min input {
  width: 5.5rem;
  min-height: var(--size-s);
  box-sizing: border-box;
  padding: 0 0.7rem;
  border: 0;
  border-radius: 999px;
  background: var(--fill-track);
  color: hsl(var(--neutral-light));
  font: inherit;
  font-size: var(--type-field);
  text-align: end;
  -moz-appearance: textfield;
}
.sp-min input::-webkit-inner-spin-button,
.sp-min input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.sp-min input:focus-visible { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.sp-choices { grid-column: 1 / -1; grid-row: 2; display: flex; flex-wrap: wrap; gap: var(--space-2); }
.sp-segments { grid-column: 1 / -1; grid-row: 2; }
.sp-filters > :not(.sp-criteria) { flex: none; }
/* The small box sits as far from the chip's start as from its top. */
.sp-check-chip {
  --box: 1rem;
  gap: var(--space-2);
  padding-inline-start: calc((var(--size-m) - var(--box)) / 2);
}
.sp-check-chip input { width: var(--box); height: var(--box); }
.sp-check-chip input:focus-visible { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.sp-criterion-label { grid-row: 1; }
.sp-segments > :not(.seg-thumb) { flex: 1; }

.sp-add { display: flex; }
.sp-add-button { gap: var(--space-2); color: hsl(var(--link)); }
.sp-meta .sp-name { display: flex; align-items: center; gap: var(--space-2); color: hsl(var(--link)); }

.sp-tab-count {
  min-width: 1.2em;
  margin-inline-start: var(--space-1);
  padding: 0 0.3em;
  border-radius: 999px;
  background: hsl(var(--primary-light));
  color: hsl(var(--accent));
  font-size: 0.75em;
  line-height: 1.5;
  text-align: center;
}

.sp-tabs img { width: 1rem; height: 1rem; }
</style>

<style>
/* The panel's view transitions: the field glides and a chosen tag flies
   into the terms, on the glide token. Scoped to the prototype's runs. */
html.sp-vt::view-transition-group(*) {
  animation-duration: var(--dur-glide);
  animation-timing-function: var(--ease-out-soft);
}
@starting-style {
  .sp-menu:popover-open { opacity: 0; scale: 0.5; }
  .sp-mobile .sp-menu:popover-open { opacity: 1; scale: none; translate: 0 100%; }
}

html.sp-vt::view-transition-old(root),
html.sp-vt::view-transition-new(root) { animation: none; }
</style>
