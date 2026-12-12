<script setup lang="ts">
// One specimen on the controls kitchen page (pages/kitchen/controls.vue): the
// control itself on a stage, where it lives in the app, how it is built, its
// measured box, and a note field for review. The page provides the forced
// state, the box outlines and the notes.
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CONTROL } from '@/modules/spotlight'
import { kitchenKey, type KitchenState } from './kitchenState'

const props = defineProps<{
  id: string
  name: string
  where?: string[]
  /** core: base.css classes only. component: the real component. replica: its scoped CSS copied here. */
  origin: 'core' | 'component' | 'replica' | 'unstyled'
  issue?: string
  stage?: 'photo' | 'gradient' | 'surface' | 'light'
  wide?: boolean
}>()

const kitchen = inject(kitchenKey) as KitchenState
const box = ref<HTMLElement>()
const open = ref(false)
const metrics = ref('')
const traits = ref<string[]>([])

const FORCEABLE = 'button, a, input, select, textarea, summary, [tabindex], [data-force]'
const FORCED = ['kc-hover', 'kc-press', 'kc-focus']

const note = computed({
  get: () => kitchen.notes.value[props.id] ?? '',
  set: (value: string) => {
    const next = { ...kitchen.notes.value }
    if (value.trim()) next[props.id] = value
    else delete next[props.id]
    kitchen.notes.value = next
  }
})

const px = (value: string) => {
  const n = parseFloat(value)
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : value
}

function target(): HTMLElement | null {
  const root = box.value
  if (!root) return null
  return root.querySelector<HTMLElement>('[data-m]') ?? root.querySelector<HTMLElement>(FORCEABLE)
}

function measure() {
  const el = target()
  if (!el) {
    metrics.value = ''
    traits.value = []
    return
  }
  const style = getComputedStyle(el)
  const rect = el.getBoundingClientRect()
  const pad = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(px)
  const padText = pad[0] === pad[2] && pad[1] === pad[3] ? `${pad[0]} ${pad[1]}` : pad.join(' ')
  const parts = [
    `${px(String(rect.width))}×${px(String(rect.height))}`,
    `pad ${padText}`,
    `r ${px(style.borderTopLeftRadius)}`,
    `${px(style.fontSize)}/${style.fontWeight}`
  ]
  const parent = el.parentElement
  if (parent && parent !== box.value && parent.children.length > 1) {
    const ps = getComputedStyle(parent)
    if (/flex|grid/.test(ps.display) && ps.columnGap !== 'normal') parts.push(`gap ${px(ps.columnGap)}`)
  }
  metrics.value = parts.join(' · ')

  const controls = Array.from(box.value!.querySelectorAll<HTMLElement>(FORCEABLE))
  const core = controls.filter((c) => c.matches(CONTROL)).length
  const list: string[] = []
  if (controls.length) list.push(core === controls.length ? 'core states' : core ? `core ${core}/${controls.length}` : 'own states')
  if (core) list.push('spotlight', 'ripple')
  if (box.value!.querySelector('.glass, .glass-rim')) list.push('glass rim')
  traits.value = list
}

function applyForced() {
  const root = box.value
  if (!root) return
  const state = kitchen.forced.value
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(FORCEABLE))) {
    el.classList.remove(...FORCED)
    if (el.dataset.kcDisabled === 'forced') {
      (el as HTMLButtonElement).disabled = false
      delete el.dataset.kcDisabled
    }
    if (state === 'hover') el.classList.add('kc-hover')
    if (state === 'press') el.classList.add('kc-hover', 'kc-press')
    if (state === 'focus') el.classList.add('kc-focus')
    if (state === 'disabled' && 'disabled' in el && !(el as HTMLButtonElement).disabled) {
      (el as HTMLButtonElement).disabled = true
      el.dataset.kcDisabled = 'forced'
    }
    if (state === 'hover' || state === 'press') {
      el.style.setProperty('--mx', '50%')
      el.style.setProperty('--my', '35%')
    }
  }
  nextTick(measure)
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => measure())
  if (box.value) observer.observe(box.value)
  document.fonts?.ready.then(measure)
  applyForced()
})
onBeforeUnmount(() => observer?.disconnect())
watch(kitchen.forced, applyForced)
</script>

<template>
  <article :id="`spec-${id}`" class="spec" :class="{ 'spec-wide': wide }">
    <header class="spec-head">
      <a class="spec-id" :href="`#spec-${id}`">{{ id }}</a>
      <h3 class="spec-name">{{ name }}</h3>
      <span class="spec-origin" :data-origin="origin">{{ origin }}</span>
    </header>
    <div ref="box" class="spec-stage" :data-stage="stage ?? kitchen.backdrop.value" :class="{ 'kc-boxes': kitchen.boxes.value }">
      <slot />
    </div>
    <p v-if="metrics" class="spec-metrics"><code>{{ metrics }}</code></p>
    <p v-if="traits.length" class="spec-traits">
      <span v-for="trait in traits" :key="trait">{{ trait }}</span>
    </p>
    <p v-if="issue" class="spec-note">{{ issue }}</p>
    <ul v-if="where?.length" class="spec-where">
      <li v-for="place in where" :key="place"><code>{{ place }}</code></li>
    </ul>
    <div class="spec-review">
      <button type="button" class="button button-quiet button-tiny" :aria-expanded="open" @click="open = !open">
        {{ kitchen.notes.value[id] ? 'Edit note' : 'Note' }}
      </button>
      <p v-if="!open && kitchen.notes.value[id]" class="spec-saved">{{ kitchen.notes.value[id] }}</p>
    </div>
    <textarea v-if="open" v-model="note" class="spec-textarea" rows="3" :aria-label="`Note on ${id}`" :placeholder="`What should ${id} become?`" />
  </article>
</template>

<style scoped>
.spec {
  display: grid;
  align-content: start;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.75rem;
  border-radius: var(--radius-m);
  background: hsl(var(--compl-dark) / 55%);
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

.spec-wide {
  grid-column: 1 / -1;
}

.spec:target {
  box-shadow: inset 0 0 0 2px hsl(var(--primary-light));
}

.spec-head {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  min-width: 0;
}

.spec-id {
  flex: none;
  color: hsl(var(--primary-light));
  font-family: ui-monospace, monospace;
  font-size: 0.8rem;
  font-weight: 700;
  text-decoration: none;
}

.spec-name {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 0.85rem;
  font-weight: 700;
}

.spec-origin {
  flex: none;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: var(--fill-tonal);
  color: hsl(var(--text-muted));
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.spec-origin[data-origin='core'] { color: hsl(var(--aqua)); }
.spec-origin[data-origin='component'] { color: hsl(var(--aer)); }
.spec-origin[data-origin='replica'] { color: hsl(var(--lux)); }
.spec-origin[data-origin='unstyled'] { color: hsl(var(--primary-light)); }

/* The stage is concentric with the card: card radius less its padding */
.spec-stage {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  min-height: 6rem;
  padding: 1rem;
  border-radius: calc(var(--radius-m) - 0.75rem);
  color: hsl(var(--neutral-light));
}

.spec-stage[data-stage='surface'] {
  background: hsl(var(--compl-dark));
}

.spec-stage[data-stage='photo'] {
  background: center / cover url('@/assets/tanaka.webp'), hsl(var(--compl));
}

.spec-stage[data-stage='gradient'] {
  background: var(--primary-gradient);
}

.spec-stage[data-stage='light'] {
  background: hsl(var(--neutral-light) / 92%);
}

.spec-metrics,
.spec-note,
.spec-saved {
  margin: 0;
  font-size: 0.75rem;
}

.spec-metrics code {
  color: hsl(var(--text-muted));
  font-size: 0.7rem;
  word-break: break-word;
}

.spec-traits {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0;
}

.spec-traits span {
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  background: hsl(var(--aqua) / 14%);
  color: hsl(var(--aer));
  font-size: 0.65rem;
  font-weight: 700;
}

.spec-note {
  color: hsl(var(--primary-text));
  line-height: 1.45;
}

.spec-where {
  display: grid;
  gap: 0.1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.spec-where code {
  color: hsl(var(--text-muted));
  font-size: 0.68rem;
  word-break: break-all;
}

.spec-review {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.spec-saved {
  min-width: 0;
  overflow: hidden;
  color: hsl(var(--lux));
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spec-textarea {
  font-size: 0.85rem;
}
</style>
