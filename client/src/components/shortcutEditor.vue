<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { apple, cancelSequence, catalog, keyCaps, keyLabel, type ShortcutEntry } from '@/modules/shortcuts'

// A sandbox for trying the interaction. Never write into the app's catalog.
const changes = reactive(new Map<string, string[]>())
const keys = (entry: ShortcutEntry) => changes.get(entry.id) ?? entry.keys
const locked = (entry: ShortcutEntry) => ['close', 'submit', 'grid-enter', 'grid-screen', 'grid-ends', 'post-pan'].includes(entry.id)
  || entry.keys.some(key => key.includes('digit')) || (entry.group === 'Search' && entry.id !== 'search-exclude')
const query = ref('')
const modified = ref(false)
const lookup = ref('')
const groups = computed(() => {
  const rows = new Map<string, ShortcutEntry[]>()
  const text = query.value.trim().toLowerCase()
  for (const entry of catalog) {
    if (modified.value && !changes.has(entry.id)) continue
    if (lookup.value && !keys(entry).some(key => overlaps(key, lookup.value))) continue
    const terms = [entry.label, entry.group, ...keys(entry), ...keys(entry).map(keyLabel)]
    if (!terms.some(term => term.toLowerCase().includes(text))) continue
    if (!rows.has(entry.group)) rows.set(entry.group, [])
    rows.get(entry.group)!.push(entry)
  }
  return [...rows]
})

const dialog = ref<HTMLDialogElement>()
const entry = ref<ShortcutEntry>()
const original = ref('')
const draft = ref('')
const error = ref('')
const resetGroup = ref('')
const title = computed(() => resetGroup.value
  ? (resetGroup.value === '*' ? 'Reset all shortcuts?' : 'Reset ' + resetGroup.value + ' shortcuts?')
  : entry.value?.label ?? 'Find by shortcut')

async function open(action?: ShortcutEntry, key = '', reset = '') {
  cancelSequence()
  entry.value = action
  original.value = key
  resetGroup.value = reset
  draft.value = error.value = ''
  await nextTick()
  dialog.value?.showModal()
}

function capture(event: KeyboardEvent) {
  if (event.target !== dialog.value?.querySelector('.capture') || event.key === 'Escape' || event.key === 'Tab') return
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat || ['Shift', 'Alt', 'Meta', 'Control'].includes(event.key)) return
  if (event.isComposing || ['Dead', 'Unidentified'].includes(event.key)) {
    error.value = 'Try a different key.'
    return
  }
  if (event.key === 'Enter' && draft.value && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (!conflict.value && !error.value) apply()
    return
  }
  const modifiers = [event.metaKey && (apple ? 'mod' : 'Meta'), event.ctrlKey && (apple ? 'Ctrl' : 'mod'),
    event.altKey && 'alt', event.shiftKey && 'shift'].filter(Boolean)
  const physical = ['Minus', 'Equal', 'Digit0', 'BracketLeft', 'BracketRight'].includes(event.code)
  let key = physical ? event.code : event.key === ' ' ? 'Space' : event.key
  if (key.length === 1) key = key.toLowerCase()
  if (key === '+' && !physical) key = 'Equal'
  if (key === '?' && event.shiftKey) modifiers.pop()
  const stroke = [...modifiers, key].join('+')
  error.value = ''
  draft.value = draft.value && (!conflict.value || prefix.value) && !draft.value.includes(' ') ? draft.value + ' ' + stroke : stroke
}

function overlaps(a: string, b: string) {
  const left = a.split(' ')
  const right = b.split(' ')
  return left.slice(0, right.length).every((part, i) => part === right[i]
    || (part === 'digit' && /^[1-9]$/.test(right[i])) || (right[i] === 'digit' && /^[1-9]$/.test(part)))
}

// Approximate context overlap until the real dispatcher owns conflict checks.
const conflict = computed(() => {
  const target = entry.value
  if (!target || !draft.value) return
  return catalog.find(other => {
    const shared = ['Global', 'Go to']
    if (target.group !== other.group && !shared.includes(target.group) && !shared.includes(other.group)
      && ![target.group, other.group].every(group => group === 'Grid' || group === 'Album')) return false
    return keys(other).some(key => !(other.id === target.id && key === original.value) && overlaps(key, draft.value))
  })
})

const prefix = computed(() => conflict.value && keys(conflict.value).some(key => key.startsWith(draft.value + ' ')))

function update(action: ShortcutEntry, next: string[]) {
  if (next.length === action.keys.length && next.every((key, index) => key === action.keys[index])) changes.delete(action.id)
  else changes.set(action.id, next)
}

function apply(remove = false) {
  if (resetGroup.value) {
    for (const action of catalog) if (resetGroup.value === '*' || action.group === resetGroup.value) changes.delete(action.id)
  } else if (entry.value) {
    const next = [...keys(entry.value)]
    if (!original.value) next.push(draft.value)
    else if (remove) next.splice(next.indexOf(original.value), 1)
    else next[next.indexOf(original.value)] = draft.value
    update(entry.value, next)
  } else {
    lookup.value = draft.value
    query.value = ''
    modified.value = false
  }
  dialog.value?.close()
}
</script>

<template>
  <section class="editor">
    <h2 class="section-title">Keyboard shortcuts</h2>
    <p class="page-subtitle">Preview only. Changes stay here until you leave Controls. Your shortcuts still work as before.</p>
    <div class="tools">
      <div class="search">
        <Icon name="mode-search" size="1.15rem" />
        <input v-if="!lookup" v-model="query" type="search" placeholder="Search actions or keys" aria-label="Search actions or keys">
        <button v-else class="chip" @click="lookup = ''">{{ keyLabel(lookup) }} ×</button>
        <button class="button button-small button-icon" aria-label="Find by shortcut" title="Find by shortcut" @click="open()">
          <Icon name="preferences-controls" size="1.25rem" />
        </button>
      </div>
      <button class="chip" :aria-pressed="modified" @click="modified = !modified">Modified ({{ changes.size }})</button>
      <button class="button button-quiet button-small" :disabled="!changes.size" @click="open(undefined, '', '*')">Reset all</button>
    </div>
    <p v-if="!groups.length" class="notice">No matching shortcuts. <button class="button button-small" @click="query = lookup = ''; modified = false">Show all</button></p>
    <section v-for="[group, rows] in groups" :key="group">
      <div class="page-title-row">
        <h3>{{ group }}</h3>
        <button v-if="catalog.some(item => item.group === group && changes.has(item.id))" class="button button-small button-quiet" @click="open(undefined, '', group)">Reset group</button>
      </div>
      <ul class="list">
        <li v-for="action in rows" :key="action.id" class="binding" :class="{ changed: changes.has(action.id) }">
          <span>{{ action.label }}</span>
          <div class="keys">
            <button v-if="changes.has(action.id)" class="button button-quiet button-small" :aria-label="'Reset ' + action.label" @click="changes.delete(action.id)">Reset</button>
            <span v-if="!keys(action).length" class="page-subtitle">Unassigned</span>
            <button v-for="key in keys(action)" :key="key" class="key" :disabled="locked(action)"
              :aria-label="(locked(action) ? 'Fixed ' : 'Edit ') + action.label + ' ' + keyLabel(key)" @click="open(action, key)">
              <template v-for="(stroke, i) in key.split(' ')" :key="i">
                <small v-if="i">then</small>
                <kbd v-for="(cap, n) in keyCaps(stroke)" :key="n">{{ cap }}</kbd>
              </template>
            </button>
            <button v-if="!locked(action)" class="button button-icon button-small button-quiet add" :aria-label="'Add shortcut for ' + action.label" @click="open(action)">+</button>
            <svg v-else class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" role="img" aria-label="Fixed shortcut">
              <rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>
            </svg>
          </div>
        </li>
      </ul>
    </section>
    <dialog ref="dialog" class="popover" aria-labelledby="edit-title" @keydown.stop="capture" @keydown.esc.prevent="dialog?.close()">
      <p class="page-subtitle">{{ entry?.group ?? 'Keyboard shortcuts' }}</p>
      <h3 id="edit-title">{{ title }}</h3>
      <template v-if="!resetGroup">
        <p class="page-subtitle">Press a shortcut or two keys in sequence. Enter confirms, Esc cancels.</p>
        <button class="capture" title="Click to record again" autofocus @click="draft = error = ''" aria-live="polite">
          <template v-if="draft">
            <template v-for="(stroke, i) in draft.split(' ')" :key="i">
              <small v-if="i">then</small>
              <kbd v-for="(cap, n) in keyCaps(stroke)" :key="n">{{ cap }}</kbd>
            </template>
          </template>
          <span v-else>Listening…</span>
        </button>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="prefix" role="status" class="page-subtitle">This starts a sequence. Press the second key.</p>
        <p v-else-if="conflict" role="alert">Already used by {{ conflict.group }} · {{ conflict.label }}. Try another shortcut.</p>
        <p v-else-if="original" class="page-subtitle">Current shortcut · {{ keyLabel(original) }}</p>
      </template>
      <div class="actions">
        <button v-if="original" class="button button-small button-danger button-quiet" @click="apply(true)">Remove</button>
        <button class="button button-small" @click="dialog?.close()">Cancel</button>
        <button class="button button-small button-primary" :disabled="!resetGroup && (!draft || !!conflict || !!error)" @click="apply()">
          {{ resetGroup ? 'Reset' : entry ? 'Apply' : 'Find' }}
        </button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.editor { max-width: 48rem; }
.tools, .keys, .search, .capture, .key, .actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.tools {
  flex-wrap: wrap;
  margin: 1.25rem 0;
  position: sticky;
  top: var(--header-height);
  z-index: 2;
  padding-block: 0.6rem;
  background: var(--fill-glass);
  backdrop-filter: var(--popout-filter);
  border-radius: calc(var(--size-l) / 2 + 0.6rem);
  padding-inline: 0.6rem;
}
.search {
  flex: 1 1 16rem;
  min-width: 0;
  border-radius: calc(var(--size-s) / 2 + 0.35rem);
  background: hsl(var(--surface));
  padding: 0.35rem 0.35rem 0.35rem 0.9rem;
}
.search:focus-within { outline: 2px solid hsl(var(--primary-light)); }
.search .icon { width: 1.15rem; flex: none; }
.search input { min-width: 0; min-height: var(--size-s); background: none; padding: 0; border: 0; outline: none; box-shadow: none; font-size: 0.9rem; }
.search > :last-child { margin-left: auto; flex: none; }
h3 { font-size: 1rem; margin: 0; }
.page-title-row { min-height: 2.6rem; margin-top: 1rem; }
.binding {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 0.5rem 0.6rem 0.5rem 0.9rem;
  gap: 0.35rem 1rem;
  font-size: 0.9rem;
  font-weight: 600;
}
.binding + .binding { border-top: 1px solid hsl(var(--line)); }
.changed > span { color: hsl(var(--primary-text)); }
.keys { margin-left: auto; flex-wrap: wrap; justify-content: end; }
.key, .capture { background: none; border: 0; color: inherit; padding: 0; gap: 0.2rem; }
.key { min-height: 2.1rem; border-radius: 0.45rem; }
kbd { height: 1.85rem; min-width: 1.85rem; color: inherit; background: hsl(var(--surface-raised)); border-color: hsl(var(--line)); border-bottom-width: 2px; font-size: 0.8rem; }
small, .lock, .key:disabled { color: hsl(var(--text-muted)); }
small { padding-inline: 0.2rem; }
.key:hover:enabled kbd { border-color: hsl(var(--primary-light)); }
.add { font-size: 1.2rem; }
.lock { width: 1rem; padding-inline: calc((var(--size-s) - 1rem) / 2); }
dialog { width: min(26rem, calc(100vw - 2rem)); border: 0; padding: 1.35rem; color: inherit; }
dialog::backdrop { background: hsl(var(--surface-sunken) / 65%); }
dialog h3 { margin: 0.3rem 0 0.85rem; font-size: 1.35rem; }
.capture { justify-content: center; flex-wrap: wrap; width: 100%; margin: 1rem 0; min-height: 5rem; border-radius: var(--radius-s); background: var(--fill-track); color: hsl(var(--primary-text)); }
.capture kbd { min-width: 2.4rem; height: 2.4rem; font-size: 1.1rem; }
[role=alert] { color: hsl(var(--primary-text)); font-size: 0.85rem; }
.actions { margin-top: 1.25rem; justify-content: end; flex-wrap: wrap; }
.button-danger { margin-right: auto; }
@media (max-width: 1024px) {
  .tools { top: 0; border-radius: var(--radius-m); }
  .search input { font-size: 1rem; }
}
</style>
