<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { assigned as keys, cancelSequence, defaults as catalog, overrides, overlaps, recordedStroke, keyCaps, keyLabel, type ShortcutEntry } from '@/modules/shortcuts'
import { springEnter, springLeave, stopMotion } from '@/modules/motion'
import { controls } from '@/modules/controls'

const changes = computed(() => new Set(Object.keys(overrides.value)))
const locked = (entry: ShortcutEntry) => ['close', 'submit', 'grid-enter', 'grid-screen', 'grid-ends', 'post-pan'].includes(entry.id)
  || entry.keys.some(key => key.includes('digit')) || (entry.group === 'Search' && entry.id !== 'search-exclude')
const query = ref('')
const modified = ref(false)
const lookup = ref('')
const groups = computed(() => {
  const rows = new Map<string, ShortcutEntry[]>()
  const text = query.value.trim().toLowerCase()
  for (const entry of catalog) {
    if (modified.value && !changes.value.has(entry.id)) continue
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

let closing = false
function close() {
  const el = dialog.value
  if (!el?.open || closing) return
  closing = true
  springLeave(el, () => {
    el.close()
    closing = false
  })
}
onBeforeUnmount(() => { if (dialog.value) stopMotion(dialog.value) })

async function open(action?: ShortcutEntry, key = '', reset = '') {
  cancelSequence()
  entry.value = action
  original.value = key
  resetGroup.value = reset
  draft.value = error.value = ''
  await nextTick()
  if (dialog.value) {
    dialog.value.showModal()
    springEnter(dialog.value, () => {})
  }
}

function capture(event: KeyboardEvent) {
  if (closing || event.target !== dialog.value?.querySelector('.capture') || event.key === 'Escape' || event.key === 'Tab') return
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat || ['Shift', 'Alt', 'Meta', 'Control'].includes(event.key)) return
  const stroke = recordedStroke(event)
  if (!stroke) {
    error.value = 'This key cannot be recorded. Try a different one.'
    return
  }
  if (event.key === 'Enter' && draft.value && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (!conflict.value && !error.value) apply()
    return
  }
  error.value = ''
  draft.value = draft.value && (!conflict.value || prefix.value) && !draft.value.includes(' ') ? draft.value + ' ' + stroke : stroke
}

// Search and pins can be open over a grid or a post. Albums contain a grid.
function simultaneous(a: ShortcutEntry, b: ShortcutEntry) {
  const local = ['Grid', 'Album', 'Post']
  return !local.includes(a.group) || !local.includes(b.group) || (a.group === 'Post') === (b.group === 'Post')
}
const conflict = computed(() => {
  const target = entry.value
  if (!target || !draft.value) return
  return catalog.find(other => {
    if (!simultaneous(target, other)) return false
    return keys(other).some(key => !(other.id === target.id && key === original.value) && overlaps(key, draft.value))
  })
})

const prefix = computed(() => conflict.value && keys(conflict.value).some(key => key.startsWith(draft.value + ' ')))

function update(action: ShortcutEntry, next: string[]) {
  if (next.length === action.keys.length && next.every((key, index) => key === action.keys[index])) delete overrides.value[action.id]
  else overrides.value[action.id] = next
}

const resetError = ref('')
function restore(actions: ShortcutEntry[]) {
  resetError.value = ''
  if (actions.length === catalog.length) {
    overrides.value = {}
    return
  }
  for (const action of actions) {
    const collision = catalog.find(other => !actions.includes(other) && simultaneous(action, other)
      && keys(other).some(key => action.keys.some(original => overlaps(original, key))))
    if (collision) {
      resetError.value = 'Reset blocked. Reassign ' + collision.group + ' · ' + collision.label + ' first.'
      return
    }
  }
  for (const action of actions) delete overrides.value[action.id]
}

function apply(remove = false) {
  if (closing || (!remove && !resetGroup.value && (!draft.value || conflict.value || error.value))) return
  resetError.value = ''
  if (resetGroup.value) {
    restore(catalog.filter(action => resetGroup.value === '*' || action.group === resetGroup.value))
  } else if (entry.value) {
    const next = [...keys(entry.value)]
    if (original.value && !next.includes(original.value)) {
      error.value = 'This shortcut changed in another tab. Close and reopen the editor.'
      return
    }
    if (!original.value) next.push(draft.value)
    else if (remove) next.splice(next.indexOf(original.value), 1)
    else next[next.indexOf(original.value)] = draft.value
    update(entry.value, next)
  } else {
    lookup.value = draft.value
    query.value = ''
    modified.value = false
  }
  close()
}
</script>

<template>
  <section class="editor">
    <h3>Shortcut assignments</h3>
    <p class="page-subtitle">{{ !controls.keyboard ? 'Keyboard shortcuts are off. You can still edit assignments.' : 'Select a key to edit it or use + to add another shortcut.' }}</p>
    <div class="tools">
      <div class="search">
        <Icon name="mode-search" size="1.15rem" />
        <input v-if="!lookup" v-model="query" type="search" placeholder="Search actions or keys" aria-label="Search actions or keys">
        <button v-else class="chip" @click="lookup = ''">{{ keyLabel(lookup) }} ×</button>
        <button class="button button-m button-icon" aria-label="Find by shortcut" data-tip="Find by shortcut" @click="open()">
          <Icon name="preferences-controls" size="1.25rem" />
        </button>
      </div>
      <button class="chip" :aria-pressed="modified" @click="modified = !modified">Modified ({{ changes.size }})</button>
      <button class="button button-quiet button-m" :disabled="!changes.size" @click="open(undefined, '', '*')">Reset all</button>
    </div>
    <p v-if="resetError" role="alert">{{ resetError }}</p>
    <p v-if="!groups.length" class="notice">No matching shortcuts. <button class="button button-m" @click="query = lookup = ''; modified = false">Show all</button></p>
    <section v-for="[group, rows] in groups" :key="group">
      <div class="page-title-row">
        <h3>{{ group }}</h3>
        <button v-if="catalog.some(item => item.group === group && changes.has(item.id))" class="button button-m button-quiet" @click="open(undefined, '', group)">Reset group</button>
      </div>
      <ul class="list">
        <li v-for="action in rows" :key="action.id" class="binding" :class="{ changed: changes.has(action.id) }">
          <span>{{ action.label }}</span>
          <div class="keys">
            <button v-if="changes.has(action.id)" class="button button-quiet button-m" :aria-label="'Reset ' + action.label" @click="restore([action])">Reset</button>
            <span v-if="!keys(action).length" class="page-subtitle">Unassigned</span>
            <button v-for="key in keys(action)" :key="key" class="button button-quiet button-s key" :disabled="locked(action)"
              :aria-label="(locked(action) ? 'Fixed ' : 'Edit ') + action.label + ' ' + keyLabel(key)" @click="open(action, key)">
              <template v-for="(stroke, i) in key.split(' ')" :key="i">
                <small v-if="i">then</small>
                <kbd class="key-s" v-for="(cap, n) in keyCaps(stroke)" :key="n">{{ cap }}</kbd>
              </template>
            </button>
            <button v-if="!locked(action)" class="button button-icon button-m button-quiet add" :aria-label="'Add shortcut for ' + action.label" @click="open(action)">+</button>
            <svg v-else class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" role="img" aria-label="Fixed shortcut">
              <rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>
            </svg>
          </div>
        </li>
      </ul>
    </section>
    <dialog ref="dialog" class="popover" aria-labelledby="edit-title" @keydown.stop="capture" @cancel.prevent="close">
      <p class="page-subtitle">{{ entry?.group ?? 'Keyboard shortcuts' }}</p>
      <h3 id="edit-title">{{ title }}</h3>
      <template v-if="!resetGroup">
        <p class="page-subtitle">Press a shortcut or two keys in sequence. Enter confirms, Esc cancels.</p>
        <button class="capture" aria-label="Record shortcut" data-tip="Click to record again" autofocus @click="draft = error = ''" aria-live="polite">
          <template v-if="draft">
            <template v-for="(stroke, i) in draft.split(' ')" :key="i">
              <small v-if="i">then</small>
              <kbd class="key-l" v-for="(cap, n) in keyCaps(stroke)" :key="n">{{ cap }}</kbd>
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
        <button v-if="original" class="button button-m button-danger button-quiet" @click="apply(true)">Remove</button>
        <button class="button button-m" @click="close()">Cancel</button>
        <button class="button button-m button-primary" :disabled="!resetGroup && (!draft || !!conflict || !!error)" @click="apply()">
          {{ resetGroup ? 'Reset' : entry ? 'Apply' : 'Find' }}
        </button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.editor { max-width: 48rem; margin-top: 1.6rem; }
.editor > h3 { margin-bottom: 0.5rem; }
.binding { scroll-margin-block: calc(var(--header-height) + 8rem) 8rem; }
.tools, .keys, .search, .capture, .key, .actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.tools {
  flex-wrap: wrap;
  margin: 0.6rem -0.75rem 0.5rem;
  position: sticky;
  top: var(--header-height);
  z-index: 2;
  padding-block: 0.75rem;
  background: var(--fill-glass);
  backdrop-filter: var(--popout-filter);
  border-radius: calc(var(--size-l) / 2 + 0.75rem);
  padding-inline: 0.75rem;
  -webkit-backdrop-filter: var(--popout-filter);
}
.search {
  flex: 1 1 16rem;
  min-width: 0;
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: inset 0 0 0 1px hsl(var(--line));
  padding: 0.375rem 0.375rem 0.375rem 0.9rem;
}
.search:focus-within { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.search .icon { width: 1.15rem; flex: none; }
.search input { min-width: 0; min-height: var(--size-s); background: none; padding: 0; border: 0; outline: none; box-shadow: none; font-size: var(--type-field); }
.search .chip { max-width: calc(100% - 4rem); overflow: hidden; min-height: var(--size-s); }
.search > :last-child { margin-left: auto; flex: none; }
h3 { font-size: var(--type-heading); margin: 0; }
.page-title-row { min-height: 2.6rem; margin-top: 1rem; }
.binding {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 0.5rem 0.6rem 0.5rem 0.9rem;
  gap: var(--space-2) var(--space-4);
  font-size: var(--type-control-l);
  font-weight: 700;
}
.changed > span { color: hsl(var(--link)); }
.keys { margin-left: auto; flex-wrap: wrap; justify-content: end; }
.capture { border: 0; padding: 0; gap: var(--space-1); }
/* A core size-s button that holds caps: the button lights, the caps are
   inert labels inside its padding. */
.key {
  --key-gap: 0.15rem;
  gap: var(--space-1);
  padding-inline: var(--key-gap);
  /* Concentric with the square caps it holds, not round */
  border-radius: calc(var(--radius-xs) + var(--key-gap));
}
.key kbd { --key-size: calc(var(--size-s) - 2 * var(--key-gap)); }
small, .lock, .key:disabled { color: hsl(var(--text-muted)); }
small { padding-inline: 0.2rem; }
.add { font-size: 1.2rem; }
.lock { width: 1rem; padding-inline: calc((var(--size-s) - 1rem) / 2); }
dialog { width: min(26rem, calc(100vw - 2rem)); border: 0; padding: 1.35rem; color: inherit; }
dialog::backdrop { background: hsl(var(--surface-sunken) / 65%); }
dialog h3 { margin: 0.3rem 0 0.85rem; font-size: var(--type-title); }
.capture { justify-content: center; flex-wrap: wrap; width: 100%; margin: 1rem 0; min-height: 5rem; border-radius: var(--radius-s); background: var(--fill-track); color: hsl(var(--link)); }
[role=alert] { color: hsl(var(--danger)); font-size: var(--type-meta); }
.actions { margin-top: 1.25rem; justify-content: end; flex-wrap: wrap; }
.button-danger { margin-right: auto; }
@media (max-width: 1024px) {
  .tools { top: 0; gap: var(--space-2); }
  .search input { font-size: var(--type-field); }
}
</style>
