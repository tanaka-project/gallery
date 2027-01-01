<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { loadActivity, searchLabel, searchLink, type SavedSearch } from '@/modules/activity'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumsApi, type Album } from '@/modules/albums'
import { boardLabel, boards, everywhereId, galleryLink, resolveBoard } from '@/modules/boards'
import { useGalleryLayout } from '@/modules/galleryLayout'
import { canonicalTag, displayTag, parseTagQuery } from '@/modules/searchQuery'
import { focusResults } from '@/modules/galleryNavigation'
import { devMode, devPages, setDevMode } from '@/modules/devMode'
import { shortcut, activeIds, catalog, keyCaps, runShortcut, suspended, type ShortcutGroup } from '@/modules/shortcuts'
import { dataSaver, privateSession } from '@/modules/browsing'
import { sections as preferenceSections } from '@/modules/settingsNavigation'
import { openReverseSearchPicker, parseImageUrl, runReverseSearchFromUrl } from '@/modules/reverseSearch'
import { startTour, tours } from '@/modules/tours'

// The command palette (ctrl/⌘+K) and, in its reference view, the shortcut
// sheet (?). Both list rows with the keys that do the same, so using either
// teaches the shortcuts.
const props = defineProps<{ mode: 'palette' | 'sheet' }>()
const emit = defineEmits<{ close: [] }>()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { square } = useGalleryLayout()
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLInputElement>()
const listId = useId()
const text = ref('')
const active = ref(0)
const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined

interface Row {
  id: string
  label: string
  group: string
  keys?: string[]
  detail?: string
  aliases?: string
  /** Whether the row acts here; sheet rows of other contexts only inform. */
  available?: boolean
  run?: (toResults?: boolean) => unknown
}

const searches = ref<SavedSearch[]>([])
const pins = ref<SavedSearch[]>([])
const albums = ref<Album[]>([])
onMounted(async () => {
  suspended.value++
  dialog.value?.showModal()
  await nextTick()
  field.value?.focus()
  if (props.mode !== 'palette' || !auth.user) return
  const [activity, owned] = await Promise.allSettled([loadActivity(), tanakaRequest<Album[]>(albumsApi)])
  if (activity.status === 'fulfilled') {
    searches.value = activity.value.searches.slice(0, 6)
    pins.value = activity.value.pinned
  }
  if (owned.status === 'fulfilled') albums.value = owned.value
})
onUnmounted(() => { suspended.value-- })

function close() {
  dialog.value?.close()
  emit('close')
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
}

function act(run: () => unknown) {
  return () => {
    close()
    // After the dialog has returned focus, so a navigation can move it on.
    void nextTick(run)
  }
}

const contextOrder: ShortcutGroup[] = ['Post', 'Grid', 'Album', 'Search', 'Pins']
const currentBoard = computed(() => {
  const key = typeof route.query.board === 'string' ? route.query.board : typeof route.params.board === 'string' ? route.params.board : undefined
  return resolveBoard(key) ?? boards.value[0]
})

const paletteRows = computed<Row[]>(() => {
  const rows: Row[] = []
  const ids = activeIds.value
  const actionAliases: Partial<Record<string, string>> = {
    'post-similar': 'reverse image iqdb saucenao',
    'post-avatar': 'avatar icon pfp'
  }
  // Actions of the current context, then the global ones.
  for (const group of contextOrder) {
    for (const entry of catalog) {
      if (entry.group !== group || entry.keyOnly || !ids.has(entry.id)) continue
      rows.push({ id: entry.id, label: entry.label, group: 'Actions here', keys: entry.keys, aliases: actionAliases[entry.id], run: act(() => runShortcut(entry.id)) })
    }
  }
  const query = text.value.trim()
  const scopeBoard = currentBoard.value && !currentBoard.value.aggregate ? currentBoard.value.key : undefined
  const pastedImageUrl = query ? parseImageUrl(query) : undefined
  if (pastedImageUrl) {
    let host = ''
    try { host = new URL(pastedImageUrl).hostname } catch { /* ignore */ }
    rows.push({
      id: 'search-image-url', group: 'Search', label: 'Search by image URL',
      detail: host || undefined, aliases: query, keys: ['Enter'],
      run: act(() => runReverseSearchFromUrl(pastedImageUrl, { scopeBoard }))
    })
  } else if (query) {
    const tags = query.split(',').map((tag) => canonicalTag(tag)).filter((tag): tag is string => Boolean(tag))
    const board = currentBoard.value
    if (tags.length && board) {
      rows.push({
        id: 'search-text', group: 'Search', label: `Search “${tags.map(displayTag).join(', ')}”`,
        detail: board.label, aliases: query, keys: ['Enter'],
        run: (toResults) => {
          close()
          if (toResults) focusResults.value = true
          void router.push(galleryLink(board.key, { tags: tags.join(' ') }))
        }
      })
    }
  }
  rows.push({
    id: 'search-image-pick', group: 'Search', label: 'Search by image…',
    detail: currentBoard.value?.label, aliases: 'reverse image photo iqdb saucenao visual',
    run: act(() => openReverseSearchPicker(scopeBoard))
  })
  searches.value.forEach((search, index) => rows.push({
    id: `recent-${index}`, group: 'Recent searches', label: searchLabel(search), detail: boardLabel(search.board),
    run: act(() => router.push(searchLink(search)))
  }))
  pins.value.forEach((pin, index) => rows.push({
    id: `pin-${index}`, group: 'Pinned searches', label: searchLabel(pin), detail: boardLabel(pin.board),
    keys: index < 9 && shortcut('go-pin').keys.length ? [`g ${index + 1}`] : undefined, aliases: 'pin',
    run: act(() => router.push(searchLink(pin)))
  }))
  for (const entry of catalog) {
    if (entry.group !== 'Go to' || entry.keyOnly) continue
    rows.push({
      id: entry.id, label: entry.label, group: 'Go to', keys: entry.keys,
      aliases: entry.id === 'go-feed' ? 'go page pins stream home' : 'go page',
      run: act(() => runShortcut(entry.id))
    })
  }
  const onPost = ids.has('post-album-index')
  albums.value.forEach((album, index) => {
    rows.push({ id: `album-${album.id}`, group: 'Albums', label: album.title, detail: 'Open album', aliases: 'album', run: act(() => router.push({ name: 'album', params: { id: album.id } })) })
    if (onPost) {
      rows.push({
        id: `album-add-${album.id}`, group: 'Albums', label: `Add to “${album.title}”`, aliases: 'album',
        keys: index < 9 && shortcut('post-album-index').keys.length ? [String(index + 1)] : undefined, run: act(() => runShortcut('post-album-index', index + 1))
      })
    }
  })
  const tags = route.name === 'posts' && typeof route.query.tags === 'string' ? route.query.tags : undefined
  for (const board of [...boards.value.map((item) => item.key), everywhereId]) {
    rows.push({
      id: `board-${board}`, group: 'Boards', label: board === everywhereId ? 'All boards' : boardLabel(board), aliases: 'board switch',
      detail: tags ? `Search ${parseTagQuery(tags).map(displayTag).join(', ')}` : undefined,
      run: act(() => router.push(galleryLink(board, { tags })))
    })
  }
  for (const entry of catalog) {
    if (entry.group !== 'Global' || entry.keyOnly || entry.id === 'palette') continue
    if (entry.id === 'private-session') {
      if (!auth.isLoggedIn) continue
      rows.push({
        id: entry.id,
        label: privateSession.value ? 'Turn off Private session' : 'Turn on Private session',
        group: 'Settings and help',
        keys: entry.keys,
        aliases: 'incognito mask privacy recents',
        run: act(() => runShortcut(entry.id))
      })
      continue
    }
    if (entry.id === 'data-saver') {
      rows.push({
        id: entry.id,
        label: dataSaver.value ? 'Turn off Data saver' : 'Turn on Data saver',
        group: 'Settings and help',
        keys: entry.keys,
        aliases: 'network bandwidth saver preload offline',
        run: act(() => runShortcut(entry.id))
      })
      continue
    }
    rows.push({ id: entry.id, label: entry.label, group: 'Settings and help', keys: entry.keys, run: act(() => runShortcut(entry.id)) })
  }
  rows.push({
    id: 'square', group: 'Settings and help', label: square.value ? 'Original preview shapes' : 'Square previews', aliases: 'appearance crop',
    run: act(() => { square.value = !square.value })
  })
  rows.push({ id: 'preferences', group: 'Settings and help', label: 'Preferences', aliases: 'settings layout', run: act(() => router.push({ name: 'profile/preference' })) })
  for (const section of preferenceSections) {
    const slug = section.hash.slice(1)
    rows.push({
      id: `preferences-${slug}`,
      group: 'Settings and help',
      label: section.label,
      detail: 'Preferences',
      aliases: `settings preferences ${slug}`,
      run: act(() => router.push({ name: 'profile/preference', hash: section.hash }))
    })
  }
  rows.push({ id: 'keyboard-settings', group: 'Settings and help', label: 'Customize keyboard shortcuts', detail: 'Controls', aliases: 'settings keys', run: act(() => router.push({ name: 'profile/preference', hash: '#controls/keyboard' })) })
  rows.push({ id: 'about', group: 'Settings and help', label: 'About Tanaka', run: act(() => router.push({ name: 'about' })) })
  rows.push({ id: 'changelog', group: 'Settings and help', label: 'Changelog', aliases: 'releases updates version what new', run: act(() => router.push({ name: 'changelog' })) })
  rows.push({ id: 'help', group: 'Settings and help', label: 'Help', run: act(() => router.push({ name: 'help' })) })
  for (const tour of tours) {
    rows.push({
      id: `tour-${tour.id}`,
      group: 'Settings and help',
      label: `Tour: ${tour.title}`,
      detail: `${tour.steps.length} steps`,
      aliases: 'guide walkthrough help',
      run: act(() => startTour(tour.id, router))
    })
  }
  if (devMode.value) {
    rows.push({ id: 'dev-kitchen', group: 'Developer', label: 'Kitchen', detail: 'All developer pages', aliases: 'dev debug', run: act(() => router.push('/kitchen')) })
    for (const page of devPages(router)) {
      rows.push({ id: `dev-${page.path}`, group: 'Developer', label: page.title, detail: page.path, aliases: 'dev debug kitchen', run: act(() => router.push(page.path)) })
    }
    rows.push({ id: 'dev-off', group: 'Developer', label: 'Leave dev mode', detail: 'Konami code brings it back', aliases: 'dev debug', run: act(() => setDevMode(false)) })
  }
  return rows
})

const sheetRows = computed<Row[]>(() => {
  const ids = activeIds.value
  const groups: string[] = [...new Set(catalog.map((entry) => entry.group))]
  // The current contexts come first, then Global and Go to, then the rest.
  const current = groups.filter((group) => !['Global', 'Go to'].includes(group) && catalog.some((entry) => entry.group === group && ids.has(entry.id)))
  const order = [...current, 'Global', 'Go to', ...groups.filter((group) => !current.includes(group) && !['Global', 'Go to'].includes(group))]
  return order.flatMap((group) => catalog.filter((entry) => entry.group === group && entry.keys.length > 0).map((entry) => {
    const available = ids.has(entry.id) && entry.id !== 'sheet'
    return {
      id: entry.id, label: entry.label, keys: entry.keys,
      group: current.includes(group) ? `${group} (here)` : group,
      available,
      run: available && !entry.keyOnly ? act(() => runShortcut(entry.id)) : undefined
    }
  }))
})

// The label counts most: a word in it starting with the query, then the query
// anywhere in it, then its letters in order. The detail, group and aliases
// match with less weight, so "album" still finds the album rows.
function score(row: Row, query: string) {
  if (!query) return 1
  const label = row.label.toLowerCase()
  const direct = label.indexOf(query)
  if (direct >= 0) return 1000 - direct + (direct === 0 || /[\s“(]/.test(label[direct - 1]) ? 200 : 0)
  const extra = `${row.detail ?? ''} ${row.group} ${row.aliases ?? ''}`.toLowerCase()
  const side = extra.indexOf(query)
  if (side >= 0) return 300 - Math.min(side, 100)
  let at = -1
  let total = 0
  for (const letter of query) {
    if (letter === ' ') continue
    const next = label.indexOf(letter, at + 1)
    if (next < 0) return 0
    total += next - at === 1 ? 6 : next === 0 || label[next - 1] === ' ' ? 4 : 1
    at = next
  }
  return total
}

const rows = computed(() => {
  const query = text.value.trim().toLowerCase()
  const source = props.mode === 'palette' ? paletteRows.value : sheetRows.value
  if (!query) return source
  // Searching the typed tags wins over loose matches, not over a command
  // whose name contains the text.
  const scored = source.map((row) => ({ row, value: row.id === 'search-image-url' ? 900 : row.id === 'search-text' ? 500 : score(row, query) })).filter((item) => item.value > 0)
  // Rows sort within their groups, and the group with the best row leads.
  const best = new Map<string, number>()
  const first = new Map<string, number>()
  scored.forEach((item, index) => {
    best.set(item.row.group, Math.max(best.get(item.row.group) ?? 0, item.value))
    if (!first.has(item.row.group)) first.set(item.row.group, index)
  })
  return scored.sort((a, b) => (best.get(b.row.group)! - best.get(a.row.group)!) ||
    (first.get(a.row.group)! - first.get(b.row.group)!) || (b.value - a.value)).map((item) => item.row)
})
const grouped = computed(() => {
  const groups: { name: string; rows: { row: Row; index: number }[] }[] = []
  rows.value.forEach((row, index) => {
    const last = groups.at(-1)
    if (last?.name === row.group) last.rows.push({ row, index })
    else groups.push({ name: row.group, rows: [{ row, index }] })
  })
  return groups
})
watch(rows, () => { active.value = Math.min(active.value, Math.max(0, rows.value.length - 1)) })
watch(text, () => { active.value = 0 })
watch(active, async (index) => {
  await nextTick()
  document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' })
})

const countText = computed(() => `${rows.value.length} ${rows.value.length === 1 ? 'result' : 'results'}`)

function keydown(event: KeyboardEvent) {
  if (event.isComposing) return
  const count = rows.value.length
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (count) active.value = (active.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
  } else if (event.key === 'Home' && event.ctrlKey) {
    active.value = 0
  } else if (event.key === 'End' && event.ctrlKey) {
    active.value = Math.max(0, count - 1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    rows.value[active.value]?.run?.(event.metaKey || event.ctrlKey)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    if (text.value) text.value = ''
    else close()
  }
}

function cancel(event: Event) {
  // The dialog's own Esc: clear the text first, as the field does.
  event.preventDefault()
  if (text.value) text.value = ''
  else close()
}
</script>

<template>
  <dialog
    ref="dialog"
    class="command-palette glass-rim"
    :aria-label="mode === 'palette' ? 'Command palette' : 'Keyboard shortcuts'"
    @cancel="cancel"
    @click.self="close"
  >
    <div class="palette-panel">
      <input
        ref="field"
        v-model="text"
        class="palette-field"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded="true"
        :aria-controls="listId"
        :aria-activedescendant="rows.length ? `${listId}-${active}` : undefined"
        :placeholder="mode === 'palette' ? 'Search tags, pages and actions…' : 'Filter shortcuts…'"
        :aria-label="mode === 'palette' ? 'Command' : 'Filter shortcuts'"
        autocomplete="off"
        autocapitalize="off"
        :spellcheck="false"
        @keydown="keydown"
      >
      <p class="visually-hidden" role="status">{{ countText }}</p>
      <div :id="listId" class="palette-list" role="listbox" :aria-label="mode === 'palette' ? 'Commands' : 'Shortcuts'">
        <div v-for="group in grouped" :key="group.name" role="group" :aria-label="group.name" class="palette-group">
          <p class="palette-group-name" aria-hidden="true">{{ group.name }}</p>
          <div
            v-for="{ row, index } in group.rows"
            :id="`${listId}-${index}`"
            :key="row.id + index"
            role="option"
            class="list-row palette-row"
            :class="{ 'is-active': index === active, 'is-unavailable': mode === 'sheet' && !row.available }"
            :aria-selected="index === active"
            :aria-disabled="row.run ? undefined : 'true'"
            @pointermove="active = index"
            @click="row.run?.()"
          >
            <span class="palette-label">{{ row.label }}</span>
            <span v-if="row.detail" class="palette-detail">{{ row.detail }}</span>
            <span v-if="row.keys?.length" class="palette-keys">
              <template v-for="(key, keyIndex) in row.keys" :key="key">
                <span v-if="keyIndex" class="palette-or">or</span>
                <template v-for="(stroke, step) in key.split(' ')" :key="step">
                  <span v-if="step" class="palette-then" aria-hidden="true">›</span>
                  <kbd v-for="(cap, capIndex) in keyCaps(stroke)" :key="`${capIndex}-${cap}`">{{ cap }}</kbd>
                </template>
              </template>
            </span>
          </div>
        </div>
        <p v-if="!rows.length" class="palette-empty">Nothing matches.</p>
      </div>
      <p class="palette-footer" aria-hidden="true">
        <kbd>↑</kbd><kbd>↓</kbd> move · <kbd>Enter</kbd> run<template v-if="mode === 'palette'"> · <kbd>{{ keyCaps('mod+Enter').join(' ') }}</kbd> search and go to results</template> · <kbd>Esc</kbd> close
      </p>
    </div>
  </dialog>
</template>

<style scoped>
.command-palette {
  width: min(36rem, calc(100vw - 2rem));
  max-height: min(34rem, calc(100svh - 6rem));
  margin: 12svh auto auto;
  padding: 0;
  border: 0;
  border-radius: calc(var(--size-l) / 2 + var(--space-2));
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  overflow: hidden;
}
.command-palette::backdrop {
  background: hsl(var(--compl-background) / 45%);
}
.palette-panel {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  max-height: inherit;
}
/* The field is a core pill field set in the panel by --space-2; the panel's
   corner is concentric with it. It always holds focus while the palette is
   open, so its outline is where typing goes. */
.palette-field {
  width: auto;
  margin: var(--space-2) var(--space-2) 0;
}
.palette-list {
  overflow-y: auto;
  padding: var(--space-2);
  overscroll-behavior: contain;
}
.palette-group {
  display: grid;
  gap: var(--space-1);
}
.palette-group-name {
  margin: 0.6rem 0.65rem 0.25rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-weight: 700;
}
/* Core rows: the active option takes the hover layer through aria-selected. */
.palette-row {
  gap: var(--space-2);
  padding: 0.3rem 0.65rem;
  border-radius: calc(var(--radius-m) - var(--space-2));
}
.palette-row.is-unavailable {
  color: hsl(var(--text-muted));
  cursor: default;
}
.palette-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.palette-detail {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.palette-keys {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-inline-start: auto;
  flex: none;
}
.palette-or,
.palette-then {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}
.palette-or {
  margin-inline: 0.2rem;
}
.palette-empty {
  margin: 1rem;
  color: hsl(var(--text-muted));
}
.palette-footer {
  margin: 0;
  padding: 0.55rem 1rem;
  border-top: 1px solid hsl(var(--line));
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}
.palette-footer kbd {
  margin-inline: 0.1rem;
}
</style>
