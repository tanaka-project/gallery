<script setup lang="ts">
// The target foundations from docs/design-system.md, drawn on the controls
// kitchen page: type roles, text colours, surface levels, radii and motion.
// Values are written out here because the new tokens (--link, --danger,
// --radius-xs) do not exist yet; once they do, this reads the tokens.
import { ref } from 'vue'

const roles = [
  { id: 'display', sample: 'Page title', size: 'clamp(2rem, 8vw, 2.6rem)', weight: 800, spacing: '-0.01em', spec: '2–2.6rem / 800', use: 'Page titles' },
  { id: 'title', sample: 'Section title', size: '1.5rem', weight: 800, spec: '1.5rem / 800', use: 'Page sections, dialog titles' },
  { id: 'heading', sample: 'Card heading', size: '1.1rem', weight: 700, spec: '1.1rem / 700', use: 'Cards, popouts, setting groups' },
  { id: 'body', sample: 'Body text for comments, wiki and descriptions.', size: '0.9rem', weight: 400, spec: '0.9rem / 400', use: 'Prose (fields stay 1rem)' },
  { id: 'control-l', sample: 'Button l', size: '0.9rem', weight: 700, spec: '0.9rem / 700', use: 'Size-l controls, row titles' },
  { id: 'control-m', sample: 'Button m', size: '0.8rem', weight: 700, spec: '0.8rem / 700', use: 'Size-m controls, chips, segmented' },
  { id: 'control-s', sample: 'Button s', size: '0.75rem', weight: 700, spec: '0.75rem / 700', use: 'Size-s and xs controls, tooltips' },
  { id: 'meta', sample: 'Meta and help text, 2 hours ago', size: '0.8rem', weight: 600, muted: true, spec: '0.8rem / 600', use: 'Secondary text, help, counts' },
  { id: 'label', sample: 'Group label', size: '0.7rem', weight: 700, spacing: '0.06em', upper: true, muted: true, spec: '0.7rem / 700 / 0.06em', use: 'Small group labels' }
]

const motions = [
  { id: 'snap', time: '150ms', ease: 'var(--ease-out-soft)', use: 'Colour, opacity, hover, small state changes' },
  { id: 'glide', time: '280ms', ease: 'var(--ease-out-soft)', use: 'Size, position, chevrons, popout entry' },
  { id: 'spring', time: '520ms', ease: 'var(--ease-spring)', use: 'Thumbs, toggles, settling, sliders' },
  { id: 'light', time: '500ms', ease: 'linear', use: 'Spotlight fade (named exception)' }
]
const played = ref(false)

// The new controls of phase 3, live.
const shape = ref<'original' | 'square'>('original')
const rating = ref<'off' | 'blur' | 'on'>('on')
const flag = ref(true)
const stepped = ref(4)
const smooth = ref(30)
const checked = ref(true)
const sort = ref<'newest' | 'oldest' | 'score'>('newest')
</script>

<template>
  <section id="target" class="target">
    <h2 class="section-title">Target foundations</h2>
    <p class="target-intro">
      From docs/design-system.md, agreed in the review of 2026-12-12 and not yet in the app.
      The controls below this section still show today's state.
    </p>

    <h3 class="target-label">Type roles</h3>
    <div class="target-card">
      <div v-for="role in roles" :key="role.id" class="type-row">
        <code>{{ role.id }}</code>
        <span :style="{ fontSize: role.size, fontWeight: role.weight, letterSpacing: role.spacing, textTransform: role.upper ? 'uppercase' : undefined, color: role.muted ? 'hsl(var(--text-muted))' : undefined }">{{ role.sample }}</span>
        <small>{{ role.spec }}<br>{{ role.use }}</small>
      </div>
    </div>

    <h3 class="target-label">Text colours</h3>
    <div class="target-grid">
      <div class="target-card">
        <code>--link · 6deg 92% 80%</code>
        <p class="sample">Read the <a href="#target" class="t-link">help</a> or open <a href="#target" class="t-link t-underline">Original file</a>.</p>
      </div>
      <div class="target-card" data-spotlight>
        <code>--danger · 1deg 78% 66%</code>
        <div class="row">
          <button type="button" class="button button-quiet button-m t-danger">Revoke</button>
          <button type="button" class="button button-m t-danger-fill">Delete it</button>
        </div>
      </div>
    </div>

    <h3 class="target-label">Surfaces</h3>
    <div class="levels">
      <div class="level-1">
        <span class="t-tag">1 · surface</span>
        <strong class="t-heading">Danbooru</strong>
        <label class="level-2 field">
          <span class="t-tag">2 · sunken</span>
          <input class="t-field" placeholder="Username">
        </label>
        <div class="row">
          <button type="button" class="button button-m">Sync now</button>
          <button type="button" class="button button-m button-quiet">Disconnect</button>
        </div>
      </div>
      <div class="level-stack">
        <span class="t-tag">0 · page (sky)</span>
        <div class="level-3 glass-rim">
          <span class="t-tag">3 · float, dialogs too</span>
          <strong class="t-heading">Add to album</strong>
          <button type="button" class="button button-m button-primary">Add post</button>
        </div>
      </div>
    </div>

    <h3 class="target-label">Radii</h3>
    <div class="target-grid">
      <div class="target-card">
        <code>full · controls and fields</code>
        <div class="row">
          <button type="button" class="button button-m">Pill</button>
          <button type="button" class="button button-icon button-m" aria-label="Close">×</button>
          <input class="t-field t-short" placeholder="Field" aria-label="Field">
        </div>
      </div>
      <div class="target-card">
        <code>m · surfaces, s · pictures</code>
        <div class="row">
          <span class="t-picture" />
          <span class="t-picture t-picture-plain" />
        </div>
      </div>
      <div class="target-card">
        <code>xs · keycaps, inline code, spoilers</code>
        <div class="row">
          <kbd class="t-kbd">Ctrl</kbd><kbd class="t-kbd">K</kbd>
          <code class="t-code">read</code>
        </div>
      </div>
    </div>

    <h3 class="target-label">Motion</h3>
    <button type="button" class="target-card motion" :class="{ 'is-played': played }" @click="played = !played">
      <span v-for="motion in motions" :key="motion.id" class="motion-row">
        <code>{{ motion.id }} · {{ motion.time }}</code>
        <span class="motion-track"><span class="motion-ball" :style="{ transitionDuration: motion.time, transitionTimingFunction: motion.ease }" /></span>
        <small>{{ motion.use }}</small>
      </span>
    </button>

    <h3 class="target-label">Controls (phase 3)</h3>
    <div class="target-grid">
      <div class="target-card">
        <code>StateSwitch · s, m, boolean</code>
        <div class="row">
          <StateSwitch v-model="shape" :options="[{ value: 'original', label: 'Original' }, { value: 'square', label: 'Square' }]" label="Shape" />
          <StateSwitch v-model="rating" :options="[{ value: 'off', label: 'Off' }, { value: 'blur', label: 'Blur' }, { value: 'on', label: 'On' }]" label="Rating">
            <template #icon="{ value }"><RatingStateIcon :state="value" /></template>
          </StateSwitch>
          <StateSwitch v-model="flag" :options="[{ value: false, label: 'Off' }, { value: true, label: 'On' }]" label="Flag" size="m" />
        </div>
      </div>
      <div class="target-card">
        <code>RangeSlider · dots {{ stepped }}, smooth {{ smooth }}</code>
        <RangeSlider v-model="stepped" :max="8" dots label="Stepped" />
        <RangeSlider v-model="smooth" :min="10" :max="60" label="Smooth" />
        <RangeSlider :model-value="3" :max="8" dots disabled label="Disabled" />
      </div>
      <div class="target-card">
        <code>Checkbox</code>
        <label class="check"><input v-model="checked" type="checkbox"> Remember me</label>
        <label class="check"><input type="checkbox"> Load original first</label>
        <label class="check"><input type="checkbox" disabled> Disabled</label>
      </div>
      <div class="target-card cb-compare">
        <code>Checkbox off: 0 today · 1 rim · 2 tonal · 3 ghost tick · 4 rim + tick on hover</code>
        <div v-for="ground in ['page', 'panel']" :key="ground" class="cb-ground" :class="`cb-on-${ground}`">
          <small>{{ ground }}</small>
          <label v-for="variant in [0, 1, 2, 3, 4]" :key="variant" class="check" :class="`cb-${variant}`">
            <input type="checkbox"> {{ variant }}
          </label>
          <label class="check cb-4"><input type="checkbox" checked> on</label>
        </div>
      </div>
      <div class="target-card">
        <code>RadioList</code>
        <RadioList
          v-model="sort"
          label="Sort"
          :options="[
            { value: 'newest', label: 'Newest' },
            { value: 'oldest', label: 'Oldest', description: 'The first posts on the board.' },
            { value: 'score', label: 'Highest score' }
          ]"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Checkbox variants for the unchecked box (review 2026-12-13). */
.cb-compare { grid-column: 1 / -1; }
.cb-ground { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-5); padding: var(--space-3) var(--space-4); border-radius: var(--radius-m); }
.cb-ground small { min-width: 3rem; color: hsl(var(--text-muted)); }
.cb-on-page { background: var(--sky); }
.cb-on-panel { background: hsl(var(--surface)); }
.cb-1 input:not(:checked),
.cb-4 input:not(:checked) {
  box-shadow: var(--sunk), inset 0 0 0 1.5px hsl(var(--neutral-light) / 22%);
}
.cb-2 input:not(:checked) {
  background: var(--tick) center / 0 no-repeat, linear-gradient(var(--fill-tonal), var(--fill-tonal));
}
.cb-3 input:not(:checked) {
  background: var(--tick) center / 72% no-repeat, linear-gradient(var(--fill-track), var(--fill-track));
  background-blend-mode: normal;
}
.cb-3 input:not(:checked),
.cb-4 input:not(:checked):hover {
  --tick: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='rgba(255,255,255,0.18)' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 12.5l4 4 8-9'/%3E%3C/svg%3E");
}
.cb-3 input:not(:checked):hover {
  --tick: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='rgba(255,255,255,0.4)' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 12.5l4 4 8-9'/%3E%3C/svg%3E");
}
.cb-4 input:not(:checked):hover {
  background: var(--tick) center / 72% no-repeat, linear-gradient(var(--fill-track), var(--fill-track));
}
.target {
  margin-block-end: 3rem;
  scroll-margin-top: 12rem;
}

.target-intro {
  max-width: 48rem;
  margin: 0 0 1rem;
  color: hsl(var(--text-muted));
  font-size: 0.9rem;
}

.target-label {
  margin: 1.5rem 0 0.5rem;
  color: hsl(var(--text-muted));
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.target-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: 1rem;
}

.target-card {
  display: grid;
  gap: 0.6rem;
  align-content: start;
  padding: 1rem;
  border-radius: var(--radius-m);
  background: hsl(var(--compl-dark) / 55%);
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

.target-card code,
.motion-row code {
  color: hsl(var(--primary-light));
  font-size: 0.72rem;
}

.type-row {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr) minmax(0, 14rem);
  align-items: baseline;
  gap: 1rem;
  padding-block: 0.4rem;
}

.type-row span {
  line-height: 1.3;
}

.type-row small,
.motion-row small {
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
}

.sample {
  margin: 0;
  font-size: 0.9rem;
}

.t-link {
  color: hsl(6deg 92% 80%);
  font-weight: 700;
  text-decoration: none;
}

.t-link:is(:hover, :focus-visible),
.t-underline {
  text-decoration: underline;
}

.t-danger {
  color: hsl(1deg 78% 66%);
}

.t-danger-fill {
  --_fill: hsl(1deg 78% 66%);
  color: #fff;
}

.levels {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 1.5rem;
  padding: 1.5rem;
  border-radius: var(--radius-m);
  background: var(--sky);
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

@media (max-width: 700px) {
  .levels {
    grid-template-columns: 1fr;
  }

  .type-row {
    grid-template-columns: 1fr;
    gap: 0.2rem;
  }
}

.level-1,
.level-3 {
  display: grid;
  gap: 0.75rem;
  align-content: start;
  padding: 1.25rem;
  border-radius: var(--radius-m);
}

.level-1 {
  background: hsl(var(--surface));
}

/* The field sits in the corners, so the panel is concentric with it. The
   label lines up with the field's text, so it clears the corner's curve. */
.level-2 {
  --_gap: var(--space-3);
  display: grid;
  gap: 0.5rem;
  padding: var(--_gap) calc(var(--_gap) + var(--field-inset));
  border-radius: calc(1.375rem + var(--_gap));
  background: var(--fill-track);
}

.level-3 {
  position: relative;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
}

.level-stack {
  display: grid;
  gap: 1rem;
  align-content: start;
}

.t-tag {
  color: hsl(var(--text-muted));
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.t-heading {
  font-size: 1.1rem;
}

/* A field takes half its single-line height as its radius */
.t-field {
  min-height: 2.75rem;
  border-radius: 1.375rem;
  font-size: 1rem;
}

.t-short {
  max-width: 9rem;
}

.t-picture {
  width: 4.5rem;
  height: 4.5rem;
  border-radius: var(--radius-s);
  background: center / cover url('@/assets/tanaka.webp');
}

.t-picture-plain {
  background: hsl(var(--compl));
}

.t-kbd,
.t-code {
  border-radius: var(--radius-xs);
}

.t-code {
  padding: 0.1rem 0.4rem;
  background: hsl(var(--neutral-light) / 8%);
}

.motion {
  width: 100%;
  border: 0;
  color: inherit;
  text-align: start;
  cursor: pointer;
}

.motion-row {
  display: grid;
  grid-template-columns: 8rem minmax(0, 1fr) minmax(0, 14rem);
  align-items: center;
  gap: 1rem;
}

.motion-track {
  position: relative;
  height: 1.35rem;
  border-radius: 999px;
  background: var(--fill-track);
}

.motion-ball {
  position: absolute;
  top: 0.2rem;
  left: 0.2rem;
  width: 0.95rem;
  height: 0.95rem;
  border-radius: 50%;
  background: linear-gradient(hsl(6deg 84% 75%), hsl(355deg 75% 66%));
  box-shadow: var(--lit);
  transition-property: left;
}

.is-played .motion-ball {
  left: calc(100% - 1.15rem);
}
</style>
