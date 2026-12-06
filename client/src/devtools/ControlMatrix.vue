<script setup lang="ts">
// Every control in every state, drawn with the real classes from base.css.
// Development only (router.ts adds the route under import.meta.env.DEV).
// Hover and press cannot be forced with CSS, so .force-hover and .force-press
// below mirror the values of the hover and press rules in base.css.
import { ref } from 'vue'

type Cell = { attrs?: Record<string, string | boolean>; force?: string }

const states: { label: string; cell: (row: Row) => Cell | undefined }[] = [
  { label: 'Rest', cell: () => ({}) },
  { label: 'Hover', cell: () => ({ force: 'force-hover' }) },
  { label: 'Press', cell: () => ({ force: 'force-hover force-press' }) },
  { label: 'Open', cell: (row) => row.open ? { attrs: { 'aria-expanded': 'true' } } : undefined },
  { label: 'Selected / on', cell: (row) => row.selected ? { attrs: row.selected } : undefined },
  { label: 'Focus', cell: () => ({ force: 'force-focus' }) },
  { label: 'Disabled', cell: () => ({ attrs: { disabled: true } }) },
]

interface Row {
  name: string
  classes: string
  label: string
  wrap?: string
  selected?: Record<string, string>
  open?: boolean
}

const rows: Row[] = [
  { name: '.button', classes: 'button', label: 'Cancel', open: true, selected: { 'aria-pressed': 'true' } },
  { name: '.button-primary', classes: 'button button-primary', label: 'Save' },
  { name: '.button-quiet', classes: 'button button-quiet', label: 'Quiet' },
  { name: '.button-danger', classes: 'button button-quiet button-danger', label: 'Sign out' },
  { name: '.glass', classes: 'button glass button-small', label: 'Glass', wrap: 'matrix-photo', selected: { 'aria-pressed': 'true' } },
  { name: '.segmented > *', classes: 'matrix-seg-item', label: 'Square', wrap: 'segmented', selected: { role: 'radio', 'aria-checked': 'true' } },
  { name: '.segmented-small', classes: 'matrix-seg-item', label: 'Blur', wrap: 'segmented segmented-small', selected: { role: 'radio', 'aria-checked': 'true' } },
  { name: '.chip', classes: 'chip', label: 'Score', selected: { role: 'radio', 'aria-checked': 'true' } },
  { name: '.tile-action', classes: 'tile-action', label: 'Album', open: true, selected: { 'aria-pressed': 'true' } },
  { name: '.trigger', classes: 'trigger', label: 'Layout', open: true },
  { name: '.nav-link', classes: 'nav-link matrix-nav', label: 'Albums', selected: { 'aria-current': 'page' } },
  { name: '.on-gradient', classes: 'button button-quiet button-small', label: 'Mode', wrap: 'tanaka-floating-pill on-gradient matrix-pill', selected: { role: 'radio', 'aria-checked': 'true' } },
]

const segmented = ref<'original' | 'square'>('square')
const rating = ref<'off' | 'blur' | 'on'>('blur')
const pinned = ref(true)
</script>

<template>
  <div class="page page-wide">
    <header class="page-header">
      <h1 class="page-title grad-type">Controls</h1>
      <p class="page-subtitle">Every control in every state, from base.css. Development only.</p>
    </header>

    <div class="matrix-scroll card">
      <table class="matrix">
        <thead>
          <tr><th>Control</th><th v-for="state in states" :key="state.label">{{ state.label }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.name">
            <th scope="row"><code>{{ row.name }}</code></th>
            <td v-for="state in states" :key="state.label">
              <template v-if="state.cell(row)">
                <div v-if="row.wrap" :class="row.wrap">
                  <button type="button" tabindex="-1" :class="[row.classes, state.cell(row)?.force]" v-bind="state.cell(row)?.attrs">{{ row.label }}</button>
                </div>
                <button v-else type="button" tabindex="-1" :class="[row.classes, state.cell(row)?.force]" v-bind="state.cell(row)?.attrs">{{ row.label }}</button>
              </template>
              <span v-else class="matrix-na">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <h2 class="section-title">Live</h2>
    <div class="card stack">
      <div v-thumb class="segmented" role="radiogroup" aria-label="Preview shape">
        <button type="button" role="radio" :aria-checked="segmented === 'original'" @click="segmented = 'original'">Original</button>
        <button type="button" role="radio" :aria-checked="segmented === 'square'" @click="segmented = 'square'">Square</button>
      </div>
      <div class="row">
        <div v-thumb class="segmented segmented-small" role="radiogroup" aria-label="Questionable">
          <button v-for="mode in (['off', 'blur', 'on'] as const)" :key="mode" type="button" role="radio" :aria-checked="rating === mode" @click="rating = mode">
            <RatingStateIcon :state="mode" /> {{ mode }}
          </button>
        </div>
        <button type="button" class="button button-small" :aria-pressed="pinned" @click="pinned = !pinned">Pinned</button>
        <button type="button" class="button button-primary">Primary</button>
        <button type="button" class="trigger">Trigger</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.matrix-scroll {
  overflow-x: auto;
  padding: 0;
}

.matrix {
  border-collapse: collapse;
  min-width: 56rem;
  width: 100%;
  font-size: 0.8rem;
}

.matrix th,
.matrix td {
  padding: 0.75rem 0.6rem;
  text-align: center;
  vertical-align: middle;
}

.matrix thead th {
  color: hsl(var(--text-muted));
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.matrix tbody th {
  text-align: start;
  white-space: nowrap;
}

.matrix tbody tr + tr > * {
  border-top: 1px solid hsl(var(--line));
}

.matrix .segmented {
  display: inline-flex;
}

.matrix-photo {
  display: inline-flex;
  padding: 0.5rem;
  border-radius: var(--radius-s);
  background:
    radial-gradient(circle at 30% 30%, hsl(var(--lux) / 85%), transparent 60%),
    linear-gradient(135deg, hsl(348deg 40% 40%), hsl(224deg 30% 35%));
}

.matrix-pill {
  display: inline-flex;
  padding: 0.25rem;
}

.matrix-nav {
  padding: 0.5rem 0.85rem;
  border-radius: 999px;
  font-weight: 600;
}

.matrix-na {
  color: hsl(var(--text-muted) / 40%);
}

/* Mirrors of the hover, press and focus rules in base.css */
.force-hover {
  --_layer: var(--layer-hover);
  --_halo: inset 0 0 1em hsl(var(--neutral-light) / 12%);
  --mx: 50%;
  --my: 35%;
}

.force-hover:not([aria-checked='true'], [aria-current])::after {
  opacity: 1;
}

.force-press {
  --_layer: var(--layer-press);
  transform: scale(0.95);
}

.force-focus {
  --_ring: 0 0 0 2px var(--ring-gap), 0 0 0 4px hsl(var(--primary-light)), 0 0 1rem 0.3rem hsl(var(--primary-dark) / 45%);
}

[aria-checked='true'].force-hover,
[aria-checked='true'].force-press {
  --_layer: transparent;
  --_halo: 0 0 #0000;
  transform: none;
}
</style>
