<route>
name: kitchenfoundations
meta:
  title: Foundations
  requiresAuth: false
</route>

<script setup lang="ts">
// Fundamental design system tokens that don't belong in /kitchen/controls:
// colour palette and contrast, type scale, surfaces, spacing, sizes, radii,
// motion curves, and stacking layers.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { preferences } from '@/modules/interfaceSettings'

interface Swatch {
  name: string
  token: string
  copy: string
  raw?: string
  note?: string
  isGradient?: boolean
  isLayer?: boolean
  surfaceBg?: string
}

const sections = [
  ['colour', 'Colour'],
  ['tags', 'Tag colours'],
  ['type', 'Type'],
  ['surfaces', 'Surfaces'],
  ['spacing', 'Spacing'],
  ['sizes', 'Sizes'],
  ['radii', 'Radii'],
  ['motion', 'Motion'],
  ['layers', 'Layers']
] as const

const paletteGroups: { title: string; items: Swatch[] }[] = [
  {
    title: 'Core palette',
    items: [
      { name: 'Primary light', token: '--primary-light', copy: 'hsl(var(--primary-light))', note: 'Graphic accents, focus ring, sun' },
      { name: 'Primary dark', token: '--primary-dark', copy: 'hsl(var(--primary-dark))', note: 'Sunset gradient bottom' },
      { name: 'Primary text', token: '--primary-text', copy: 'hsl(var(--primary-text))', note: 'Legacy; prefer --link for text' },
      { name: 'Accent', token: '--accent', copy: 'hsl(var(--accent))', note: 'Ink on the light search field' },
      { name: 'Wine', token: '--wine', copy: 'hsl(var(--wine))', note: 'Warm dark surface base' },
      { name: 'Neutral light', token: '--neutral-light', copy: 'hsl(var(--neutral-light))', note: 'Default ink' },
      { name: 'Compl', token: '--compl', copy: 'hsl(var(--compl))' },
      { name: 'Compl dark', token: '--compl-dark', copy: 'hsl(var(--compl-dark))', note: 'Card / panel surface' },
      { name: 'Compl background', token: '--compl-background', copy: 'hsl(var(--compl-background))', note: 'Page base, glass tint' }
    ]
  },
  {
    title: 'Semantic text',
    items: [
      { name: 'Ink', token: '--neutral-light', copy: 'hsl(var(--neutral-light))', note: 'Default body and UI text' },
      { name: 'Muted', token: '--text-muted', copy: 'hsl(var(--text-muted))', note: 'Secondary text, meta, labels' },
      { name: 'Link', token: '--link', copy: 'hsl(var(--link))', note: 'Links, accent text, dtext' },
      { name: 'Danger', token: '--danger', copy: 'hsl(var(--danger))', note: 'Destructive actions, errors' }
    ]
  },
  {
    title: 'Sunset Orange & ratings',
    items: [
      { name: 'Aqua', token: '--aqua', copy: 'hsl(var(--aqua))', note: 'Rating: safe' },
      { name: 'Aer', token: '--aer', copy: 'hsl(var(--aer))', note: 'Sync: pending / update' },
      { name: 'Terra', token: '--terra', copy: 'hsl(var(--terra))', note: 'Rating: sensitive' },
      { name: 'Lux', token: '--lux', copy: 'hsl(var(--lux))', note: 'Rating: questionable' },
      { name: 'Ignis', token: '--ignis', copy: 'hsl(var(--ignis))' },
      { name: 'Explicit', token: '--rating-explicit', copy: 'hsl(var(--rating-explicit))', note: 'Alias of --primary-light' }
    ]
  },
  {
    title: 'Glass rim & light',
    items: [
      { name: 'Rim core', token: '--rim-core', copy: 'hsl(var(--rim-core))' },
      { name: 'Rim blue', token: '--rim-blue', copy: 'hsl(var(--rim-blue))' }
    ]
  },
  {
    title: 'Gradients & translucent fills',
    items: [
      { name: 'Primary gradient', token: '--primary-gradient', copy: 'var(--primary-gradient)', isGradient: true, note: 'Selected, primary, sun' },
      { name: 'Fill tonal', token: '--fill-tonal', copy: 'var(--fill-tonal)', isLayer: true, note: 'Default control fill' },
      { name: 'Fill tint', token: '--fill-tint', copy: 'var(--fill-tint)', isLayer: true, note: 'Active toggle fill' },
      { name: 'Fill track', token: '--fill-track', copy: 'var(--fill-track)', isLayer: true, note: 'Tracks and fields' },
      { name: 'Fill glass', token: '--fill-glass', copy: 'var(--fill-glass)', isLayer: true, note: 'Popouts, dialogs, chrome' },
      { name: 'Layer hover', token: '--layer-hover', copy: 'var(--layer-hover)', isLayer: true },
      { name: 'Layer press', token: '--layer-press', copy: 'var(--layer-press)', isLayer: true },
      { name: 'Line', token: '--line', copy: 'hsl(var(--line))', isLayer: true, note: 'Subtle dividers / field border' }
    ]
  }
]

const syncStates = [
  { state: 'ok', label: 'Synced (default)', note: '--aqua' },
  { state: 'offline', label: 'Offline', note: '--neutral-light / 88%' },
  { state: 'connecting', label: 'Connecting', note: '--text-muted' },
  { state: 'pending', label: 'Pending', note: '--aer' },
  { state: 'update', label: 'Update', note: '--aer' },
  { state: 'unreachable', label: 'Unreachable', note: '--lux' },
  { state: 'locked', label: 'Locked', note: '--lux' },
  { state: 'failed', label: 'Failed', note: '--primary-light' }
] as const

const tagCategories = [
  { key: 'artist', label: 'Artist', token: '--tag-artist', sample: 'tanaka_artist' },
  { key: 'copyright', label: 'Copyright', token: '--tag-copyright', sample: 'prisma_illya' },
  { key: 'character', label: 'Character', token: '--tag-character', sample: 'tanaka_(prisma_illya)' },
  { key: 'general', label: 'General', token: '--tag-general', sample: 'long_hair' },
  { key: 'meta', label: 'Meta', token: '--tag-meta', sample: 'highres' }
] as const

const semanticContrastTokens = [
  { label: 'Ink', token: '--neutral-light', isHslParts: true },
  { label: 'Muted', token: '--text-muted', isHslParts: true },
  { label: 'Link', token: '--link', isHslParts: true },
  { label: 'Danger', token: '--danger', isHslParts: true }
] as const

const typeRoles = [
  { role: 'display', token: '--type-display', weight: 800, tracking: '-0.01em', lineHeight: 1.15, sample: 'Tanaka gallery', use: 'Page titles' },
  { role: 'title', token: '--type-title', weight: 800, tracking: '-0.01em', lineHeight: 1.15, sample: 'Board connections', use: 'Page sections, dialog titles' },
  { role: 'heading', token: '--type-heading', weight: 700, tracking: '-0.01em', lineHeight: 1.15, sample: 'Content & filters', use: 'Cards, popouts, setting groups' },
  { role: 'body', token: '--type-body', weight: 400, tracking: '0', lineHeight: 1.45, sample: 'Browse public boards as a guest, or sign in to sync albums, history, and board connections across devices.', use: 'Prose, comments, wiki, descriptions' },
  { role: 'field', token: '--type-field', weight: 400, tracking: '0', lineHeight: 1.45, sample: 'Search tags or paste a post URL', use: 'Fields (1rem prevents iPhone zoom)' },
  { role: 'control-l', token: '--type-control-l', weight: 700, tracking: '0', lineHeight: 1.2, sample: 'Save changes', use: 'Size-l controls, row titles' },
  { role: 'control-m', token: '--type-control-m', weight: 700, tracking: '0', lineHeight: 1.2, sample: 'Filter posts', use: 'Size-m controls, chips, segmented' },
  { role: 'control-s', token: '--type-control-s', weight: 700, tracking: '0', lineHeight: 1.2, sample: 'Copy link', use: 'Size-s and xs controls, tooltips' },
  { role: 'meta', token: '--type-meta', weight: 600, tracking: '0', lineHeight: 1.45, sample: 'Updated 3 minutes ago · 42 posts', use: 'Secondary text, help, counts', muted: true },
  { role: 'label', token: '--type-label', weight: 700, tracking: '0', lineHeight: 1.2, sample: 'Rating', use: 'Small group labels', muted: true }
] as const

const spacings = [
  { token: '--space-1', rem: '0.25rem', use: 'Inside a wrapper, between segments or clustered icon buttons' },
  { token: '--space-2', rem: '0.5rem', use: 'Neighbouring controls in a row, icon to label, compact switches' },
  { token: '--space-3', rem: '0.75rem', use: 'Control to beside text, between rows of controls' },
  { token: '--space-4', rem: '1rem', use: 'Blocks inside a card or panel' },
  { token: '--space-5', rem: '1.5rem', use: 'Between groups and sections' },
  { token: '--space-6', rem: '2rem', use: 'Major section rhythm' },
  { token: '--space-7', rem: '3rem', use: 'Generous vertical breaks' }
] as const

const insets = [
  { token: '--inset-l', size: '--size-l', fontSize: '--type-control-l', label: 'Large control & field label' },
  { token: '--inset-m', size: '--size-m', fontSize: '--type-control-m', label: 'Medium control label' },
  { token: '--inset-s', size: '--size-s', fontSize: '--type-control-s', label: 'Small control label' }
] as const

const sizes = [
  { token: '--size-tile', label: 'Tile action', note: '4.65rem · icon over label in post actions' },
  { token: '--size-l', label: 'Size l', note: '2.75rem · default control & 44px touch target' },
  { token: '--size-m', label: 'Size m', note: '2.25rem · compact controls, rows (44px hit via ::before)' },
  { token: '--size-s', label: 'Size s', note: '1.85rem · inside fields & dense rows (44px hit via ::before)' },
  { token: '--size-xs', label: 'Size xs', note: '1.35rem · inside a chip or line of text, checkbox' }
] as const

const radii = [
  { token: '--radius-xs', value: '0.35rem', use: 'Keycaps, inline code, spoilers' },
  { token: '--radius-s', value: '0.75rem', use: 'Tiles, thumbnails, pictures' },
  { token: '--radius-m', value: '1.25rem', use: 'Cards, lists, popouts, dialogs' },
  { token: 'full', value: '9999px', use: 'Buttons, chips, pills, fields (half single-line height)' }
] as const

const motionTokens = [
  { key: 'snap', durToken: '--dur-snap', easeToken: '--ease-out-soft', durLabel: '150ms', easeLabel: '--ease-out-soft', use: 'Colour, opacity, hover, small state changes' },
  { key: 'glide', durToken: '--dur-glide', easeToken: '--ease-out-soft', durLabel: '280ms', easeLabel: '--ease-out-soft', use: 'Size, position, chevrons, sheet sliding in' },
  { key: 'spring', durToken: '--dur-spring', easeToken: '--ease-spring', durLabel: '520ms', easeLabel: '--ease-spring', use: 'Thumbs, toggles, settling, sliders' }
] as const

const layers = [
  { name: 'Top layer', value: 'popover / dialog', note: 'Tooltips, post peek, PopMenu, modals' },
  { name: 'Header & mobile chrome', value: '--z-chrome (999)', note: 'Sticky header, floating mobile pill' },
  { name: 'Toasts', value: '--z-toast (950)', note: 'Transient notices and undo bars' },
  { name: 'Popouts', value: '--z-popout (900)', note: 'Legacy anchored popouts over content' },
  { name: 'Page content', value: 'main (isolated)', note: 'Isolated stacking context; local z-index stays inside' }
] as const

// Live computed token values and WCAG contrast ratios
const resolvedTokens = ref<Record<string, string>>({})
const contrastOnPage = ref<Record<string, string>>({})
const contrastOnRaised = ref<Record<string, string>>({})
const contrastOnSurface = ref<Record<string, string>>({})
const copiedToken = ref<string | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | undefined

function copyValue(value: string, id: string) {
  navigator.clipboard?.writeText(value).catch(() => {})
  copiedToken.value = id
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    if (copiedToken.value === id) copiedToken.value = null
  }, 1200)
}

function parseRgb(color: string): [number, number, number] | null {
  const probe = document.createElement('canvas')
  probe.width = 1
  probe.height = 1
  const ctx = probe.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillStyle = color
  const normalized = ctx.fillStyle
  if (normalized.startsWith('#')) {
    const hex = normalized.slice(1)
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16)
      ]
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16)
      ]
    }
  }
  const match = normalized.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function relativeLuminance([r, g, b]: [number, number, number]) {
  const linear = [r, g, b].map((channel) => {
    const s = channel / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrastRatio(fg: string, bg: string): string {
  const a = parseRgb(fg)
  const b = parseRgb(bg)
  if (!a || !b) return '—'
  const l1 = relativeLuminance(a)
  const l2 = relativeLuminance(b)
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  return ratio.toFixed(2)
}

function passesAA(value: string | undefined) {
  const num = Number(value)
  return Number.isFinite(num) && num >= 4.5
}

const tagPageRef = ref<HTMLElement>()
const tagRaisedRef = ref<HTMLElement>()

function measure() {
  const root = getComputedStyle(document.documentElement)
  const next: Record<string, string> = {}
  const allTokens = [
    ...paletteGroups.flatMap((g) => g.items.map((i) => i.token)),
    ...spacings.map((s) => s.token),
    ...sizes.map((s) => s.token),
    ...insets.map((s) => s.token),
    '--surface',
    '--surface-raised',
    '--surface-sunken'
  ]
  for (const token of allTokens) {
    next[token] = root.getPropertyValue(token).trim()
  }
  resolvedTokens.value = next

  const pageBg = `hsl(${next['--compl-background']})`
  const surfaceBg = `hsl(${next['--compl-dark']})`
  const raisedBg = `hsl(${next['--surface-raised']})`

  const nextSurface: Record<string, string> = {}
  for (const item of semanticContrastTokens) {
    nextSurface[item.token] = contrastRatio(`hsl(${next[item.token]})`, surfaceBg)
  }
  contrastOnSurface.value = nextSurface

  const pageStyle = tagPageRef.value ? getComputedStyle(tagPageRef.value) : root
  const raisedStyle = tagRaisedRef.value ? getComputedStyle(tagRaisedRef.value) : root
  const nextPage: Record<string, string> = {}
  const nextRaised: Record<string, string> = {}
  for (const tag of tagCategories) {
    const pageColor = pageStyle.getPropertyValue(tag.token).trim()
    const raisedColor = raisedStyle.getPropertyValue(tag.token).trim()
    nextPage[tag.key] = contrastRatio(pageColor, pageBg)
    nextRaised[tag.key] = contrastRatio(raisedColor, raisedBg)
  }
  contrastOnPage.value = nextPage
  contrastOnRaised.value = nextRaised
}

function pxFromRem(token: string) {
  const val = resolvedTokens.value[token]
  if (!val) return ''
  const rem = parseFloat(val)
  if (!Number.isFinite(rem)) return val
  const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  return `${Math.round(rem * rootSize * 10) / 10}px`
}

// Live interface settings mirrored in the quick bar
const contrast = computed({
  get: () => preferences.value.contrast,
  set: (value) => { preferences.value = { ...preferences.value, contrast: value } }
})
const transparency = computed({
  get: () => preferences.value.transparency,
  set: (value) => { preferences.value = { ...preferences.value, transparency: value } }
})
const lighting = computed({
  get: () => preferences.value.lighting,
  set: (value: boolean) => { preferences.value = { ...preferences.value, lighting: value } }
})
const motion = computed({
  get: () => preferences.value.motion,
  set: (value) => { preferences.value = { ...preferences.value, motion: value } }
})

// Motion demo toggle
const motionAtEnd = ref(false)
function replayMotion() {
  motionAtEnd.value = !motionAtEnd.value
}

// Radius concentricity demo inset
const demoInset = ref<'--space-1' | '--space-2' | '--space-3'>('--space-2')
const demoInnerRadius = ref<'--radius-xs' | '--radius-s' | '999px'>('--radius-s')

onMounted(measure)
watch(() => [preferences.value.contrast, preferences.value.transparency], async () => {
  await nextTick()
  measure()
})
</script>

<template>
  <article class="page page-wide foundations">
    <header class="page-header">
      <h1 class="page-title grad-type">Foundations</h1>
      <p class="page-subtitle">
        Tokens from <code>color.css</code> and <code>base.css</code> as defined in <code>docs/design-system.md</code>.
        Click any swatch to copy its CSS value.
      </p>
    </header>

    <div class="kitchen-bar glass-rim">
      <div class="bar-group">
        <span class="bar-label">Lighting</span>
        <PreferenceChoice v-model="lighting" class="segmented-s" label="Lighting" :options="([true, false] as const)" />
      </div>
      <div class="bar-group">
        <span class="bar-label">Transparency</span>
        <PreferenceChoice v-model="transparency" class="segmented-s" label="Transparency" :options="(['system', 'on', 'off'] as const)" />
      </div>
      <div class="bar-group">
        <span class="bar-label">Contrast</span>
        <PreferenceChoice v-model="contrast" class="segmented-s" label="Contrast" :options="(['system', 'on', 'off'] as const)" />
      </div>
      <div class="bar-group">
        <span class="bar-label">Motion</span>
        <PreferenceChoice v-model="motion" class="segmented-s" label="Motion" :options="(['system', 'full', 'reduced', 'none'] as const)" />
      </div>
    </div>

    <nav class="kitchen-toc" aria-label="Foundations sections">
      <a v-for="[key, label] in sections" :key="key" :href="`#${key}`">{{ label }}</a>
    </nav>

    <!-- Colour palette -->
    <section id="colour" class="f-section">
      <h2 class="section-title">Colour</h2>

      <div v-for="group in paletteGroups" :key="group.title" class="f-group">
        <h3 class="f-group-title">{{ group.title }}</h3>
        <div class="swatch-grid">
          <button
            v-for="item in group.items"
            :key="`${group.title}-${item.token}-${item.name}`"
            type="button"
            class="swatch"
            @click="copyValue(item.copy, `${group.title}-${item.name}`)"
          >
            <span class="swatch-chip" :class="{ 'is-checker': item.isLayer }">
              <span
                class="swatch-fill"
                :style="{ background: item.isGradient || item.isLayer ? `var(${item.token})` : `hsl(var(${item.token}))` }"
              />
            </span>
            <span class="swatch-body">
              <span class="swatch-name">
                {{ item.name }}
                <span v-if="copiedToken === `${group.title}-${item.name}`" class="swatch-copied">Copied</span>
              </span>
              <code class="swatch-token">{{ item.token }}</code>
              <span class="swatch-raw">{{ resolvedTokens[item.token] }}</span>
              <span v-if="item.note" class="swatch-note">{{ item.note }}</span>
            </span>
          </button>
        </div>
      </div>

      <div class="f-group">
        <h3 class="f-group-title">Semantic text contrast on surface</h3>
        <div class="contrast-surface-card">
          <div v-for="item in semanticContrastTokens" :key="item.token" class="contrast-row">
            <span class="contrast-sample" :style="{ color: `hsl(var(${item.token}))` }">
              {{ item.label }} — The quick brown fox
            </span>
            <code class="contrast-token">{{ item.token }}</code>
            <span
              class="contrast-badge"
              :class="{ 'is-pass': passesAA(contrastOnSurface[item.token]) }"
            >
              {{ contrastOnSurface[item.token] }}:1
            </span>
          </div>
        </div>
      </div>

      <div class="f-group">
        <h3 class="f-group-title">Sync tones (<code>[data-sync]</code>)</h3>
        <div class="sync-grid">
          <div v-for="item in syncStates" :key="item.state" class="sync-chip" :data-sync="item.state">
            <span class="sync-dot" aria-hidden="true" />
            <span class="sync-label">{{ item.label }}</span>
            <span class="sync-note">{{ item.note }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Tag category colours -->
    <section id="tags" class="f-section">
      <h2 class="section-title">Tag category colours</h2>
      <p class="f-intro">
        Rule: text in a tag category colour reads at 4.5:1 or more on its surface. On raised panels
        (<code>.tag-search</code> over <code>--surface-raised</code>), artist, copyright and meta rise in OKLCH lightness.
      </p>
      <div class="tag-compare">
        <div ref="tagPageRef" class="tag-panel is-page">
          <p class="f-group-title">On page (<code>--compl-background</code>)</p>
          <div v-for="tag in tagCategories" :key="`page-${tag.key}`" class="tag-row">
            <span :class="`tag-${tag.key}`" class="tag-sample">{{ tag.sample }}</span>
            <span class="tag-meta">
              <code>{{ tag.token }}</code>
              <span class="contrast-badge" :class="{ 'is-pass': passesAA(contrastOnPage[tag.key]) }">
                {{ contrastOnPage[tag.key] }}:1
              </span>
            </span>
          </div>
        </div>

        <div ref="tagRaisedRef" class="tag-panel is-raised tag-search">
          <p class="f-group-title">On raised (<code>.tag-search</code> / <code>--surface-raised</code>)</p>
          <div v-for="tag in tagCategories" :key="`raised-${tag.key}`" class="tag-row">
            <span :class="`tag-${tag.key}`" class="tag-sample">{{ tag.sample }}</span>
            <span class="tag-meta">
              <code>{{ tag.token }}</code>
              <span class="contrast-badge" :class="{ 'is-pass': passesAA(contrastOnRaised[tag.key]) }">
                {{ contrastOnRaised[tag.key] }}:1
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- Type scale -->
    <section id="type" class="f-section">
      <h2 class="section-title">Type</h2>
      <p class="f-intro">
        One family: <strong>Sora</strong> (variable 400–800). Weights: 400 body, 600 secondary, 700 controls &amp; emphasis, 800 titles only. No <code>text-transform</code> anywhere.
      </p>
      <div class="type-list">
        <div v-for="item in typeRoles" :key="item.role" class="type-row">
          <div class="type-meta">
            <span class="type-role-name">{{ item.role }}</span>
            <code>{{ item.token }}</code>
            <span class="type-specs">weight {{ item.weight }} · lh {{ item.lineHeight }}</span>
          </div>
          <div
            class="type-sample"
            :class="{ 'is-muted': 'muted' in item && item.muted }"
            :style="{
              fontSize: `var(${item.token})`,
              fontWeight: item.weight,
              letterSpacing: item.tracking,
              lineHeight: item.lineHeight
            }"
          >
            {{ item.sample }}
          </div>
          <span class="type-use">{{ item.use }}</span>
        </div>
        <div class="type-row">
          <div class="type-meta">
            <span class="type-role-name">grad-type</span>
            <code>.grad-type</code>
            <span class="type-specs">display / title accent</span>
          </div>
          <div class="type-sample grad-type" style="font-size: var(--type-title); font-weight: 800; letter-spacing: -0.01em">
            Sunset gradient heading
          </div>
          <span class="type-use">Primary page titles</span>
        </div>
      </div>
    </section>

    <!-- Surfaces & elevation -->
    <section id="surfaces" class="f-section">
      <h2 class="section-title">Surfaces &amp; elevation</h2>
      <div class="surface-stage">
        <div class="surface-card lvl-page">
          <span class="surface-level">0 · Page</span>
          <code>--sky</code> + <code>--noise</code>
          <p class="surface-note">Cool indigo depth with a warm veil behind the header and soft-light grain.</p>
        </div>

        <div class="surface-card lvl-surface">
          <span class="surface-level">1 · Surface</span>
          <code>--surface</code> · <code>--radius-m</code>
          <p class="surface-note">Cards, lists and settings panels. No border.</p>
          <div class="lvl-sunken">
            <span class="surface-level">2 · Sunken</span>
            <code>--fill-track</code> + <code>--sunk</code>
            <p class="surface-note">Tracks, nested wells, checkbox and slider beds.</p>
          </div>
        </div>

        <div class="surface-float-host" aria-label="Glass surface over colourful backdrop">
          <div class="surface-float-bg" aria-hidden="true" />
          <div class="surface-card lvl-float glass-rim">
            <span class="surface-level">3 · Float (glass)</span>
            <code>--fill-glass</code> · <code>--popout-filter</code> · <code>--popout-shadow</code>
            <p class="surface-note">Popouts, dialogs, menus, header and controls over pictures.</p>
          </div>
        </div>
      </div>

      <div class="surface-extras">
        <div class="extra-tile" style="background: hsl(var(--surface-raised)); border-radius: var(--radius-m)">
          <code>--surface-raised</code>
          <span class="surface-note">Tag suggestions (solid exception)</span>
        </div>
        <div class="extra-tile" style="background: hsl(var(--surface-sunken)); border-radius: var(--radius-m)">
          <code>--surface-sunken</code>
          <span class="surface-note">Darkest base behind tracks &amp; focused fields</span>
        </div>
        <div class="extra-tile lit-tile" style="background: var(--primary-gradient); box-shadow: var(--lit); border-radius: var(--radius-m)">
          <code>--lit</code>
          <span class="surface-note">Lit sunset top edge &amp; warm glow</span>
        </div>
        <div class="extra-tile lit-inv-tile" style="background: hsl(var(--neutral-light)); color: hsl(var(--accent)); box-shadow: var(--lit-inverted); border-radius: var(--radius-m)">
          <code>--lit-inverted</code>
          <span class="surface-note">Inverted light on neutral pill</span>
        </div>
      </div>
    </section>

    <!-- Spacing & insets -->
    <section id="spacing" class="f-section">
      <h2 class="section-title">Spacing &amp; insets</h2>
      <div class="space-list">
        <div v-for="item in spacings" :key="item.token" class="space-row">
          <code class="space-token">{{ item.token }}</code>
          <span class="space-value">{{ item.rem }} · {{ pxFromRem(item.token) }}</span>
          <span class="space-bar-track">
            <span class="space-bar" :style="{ width: `var(${item.token})` }" />
          </span>
          <span class="space-use">{{ item.use }}</span>
        </div>
      </div>

      <div class="f-group">
        <h3 class="f-group-title">Control text insets</h3>
        <div class="inset-grid">
          <div v-for="item in insets" :key="item.token" class="inset-demo">
            <span class="inset-label" :style="{ marginInlineStart: `var(${item.token})` }">
              {{ item.label }} (<code>{{ item.token }}</code>)
            </span>
            <div
              class="inset-pill"
              :style="{
                height: `var(${item.size})`,
                paddingInline: `var(${item.token})`,
                fontSize: `var(${item.fontSize})`
              }"
            >
              Aligned text starts here
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Sizes -->
    <section id="sizes" class="f-section">
      <h2 class="section-title">Sizes</h2>
      <p class="f-intro">
        Every control uses one of these heights. Smaller sizes keep a 44px touch target through <code>::before</code>.
      </p>
      <div class="size-list">
        <div v-for="item in sizes" :key="item.token" class="size-row">
          <div class="size-meta">
            <span class="size-label">{{ item.label }}</span>
            <code>{{ item.token }}</code>
          </div>
          <div class="size-track">
            <span class="size-box" :style="{ height: `var(${item.token})`, minWidth: `var(${item.token})` }">
              {{ pxFromRem(item.token) }}
            </span>
            <span v-if="item.token !== '--size-tile'" class="touch-guide" title="44px touch target" />
          </div>
          <span class="size-note">{{ item.note }}</span>
        </div>
      </div>
    </section>

    <!-- Radii & concentricity -->
    <section id="radii" class="f-section">
      <h2 class="section-title">Radii &amp; concentricity</h2>
      <div class="radii-grid">
        <div v-for="item in radii" :key="item.token" class="radius-card">
          <div
            class="radius-sample"
            :style="{ borderRadius: item.token === 'full' ? '9999px' : `var(${item.token})` }"
          />
          <code class="radius-token">{{ item.token }}</code>
          <span class="radius-val">{{ item.value }}</span>
          <span class="radius-use">{{ item.use }}</span>
        </div>
      </div>

      <div class="f-group">
        <h3 class="f-group-title">Concentric corner formula (<code>outer = inner + inset</code>)</h3>
        <div class="concentric-controls">
          <div class="bar-group">
            <span class="bar-label">Inset</span>
            <div v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Demo inset">
              <button
                v-for="opt in (['--space-1', '--space-2', '--space-3'] as const)"
                :key="opt"
                type="button"
                role="radio"
                :aria-checked="demoInset === opt"
                @click="demoInset = opt"
              >
                {{ opt.replace('--', '') }}
              </button>
            </div>
          </div>
          <div class="bar-group">
            <span class="bar-label">Inner</span>
            <div v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Demo inner radius">
              <button
                v-for="[val, lbl] in ([['--radius-xs', 'xs'], ['--radius-s', 's'], ['999px', 'pill']] as const)"
                :key="val"
                type="button"
                role="radio"
                :aria-checked="demoInnerRadius === val"
                @click="demoInnerRadius = val"
              >
                {{ lbl }}
              </button>
            </div>
          </div>
        </div>

        <div class="concentric-compare">
          <div class="concentric-pair">
            <span class="concentric-caption">Concentric</span>
            <div
              class="concentric-outer"
              :style="{
                padding: `var(${demoInset})`,
                borderRadius: `calc(${demoInnerRadius === '999px' ? '1.375rem' : `var(${demoInnerRadius})`} + var(${demoInset}))`
              }"
            >
              <div
                class="concentric-inner"
                :style="{ borderRadius: demoInnerRadius === '999px' ? '999px' : `var(${demoInnerRadius})` }"
              >
                Matched curve
              </div>
            </div>
          </div>

          <div class="concentric-pair">
            <span class="concentric-caption">Mismatched (fixed radius-m)</span>
            <div
              class="concentric-outer is-mismatch"
              :style="{
                padding: `var(${demoInset})`,
                borderRadius: 'var(--radius-m)'
              }"
            >
              <div
                class="concentric-inner"
                :style="{ borderRadius: demoInnerRadius === '999px' ? '999px' : `var(${demoInnerRadius})` }"
              >
                Pinched / uneven
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Motion -->
    <section id="motion" class="f-section">
      <div class="section-head-row">
        <h2 class="section-title">Motion</h2>
        <button type="button" class="button button-m" @click="replayMotion">
          {{ motionAtEnd ? 'Reset tracks' : 'Play curves' }}
        </button>
      </div>
      <p class="f-intro">
        Popouts use <code>motion.ts</code> (<code>springEnter</code> / <code>springLeave</code>), not <code>--ease-spring</code>.
        Reduced and no-motion modes are applied globally in <code>interface.css</code>.
      </p>
      <div class="motion-list">
        <div v-for="item in motionTokens" :key="item.key" class="motion-row">
          <div class="motion-meta">
            <code>{{ item.durToken }}</code>
            <span class="motion-sub">{{ item.durLabel }} · {{ item.easeLabel }}</span>
            <span class="motion-use">{{ item.use }}</span>
          </div>
          <button type="button" class="motion-track" @click="replayMotion">
            <span
              class="motion-ball"
              :class="{ 'is-end': motionAtEnd }"
              :style="{
                transitionDuration: `var(${item.durToken})`,
                transitionTimingFunction: `var(${item.easeToken})`
              }"
            />
          </button>
        </div>
      </div>
    </section>

    <!-- Stacking layers -->
    <section id="layers" class="f-section">
      <h2 class="section-title">Layers</h2>
      <div class="layers-stack">
        <div v-for="(layer, idx) in layers" :key="layer.name" class="layer-card" :style="{ '--depth': idx }">
          <span class="layer-name">{{ layer.name }}</span>
          <code>{{ layer.value }}</code>
          <span class="layer-note">{{ layer.note }}</span>
        </div>
      </div>
    </section>
  </article>
</template>

<style scoped>
.foundations {
  --f-bar-top: calc(var(--header-bottom) + var(--space-2));
  display: grid;
  gap: var(--space-5);
  padding-block-end: var(--space-7);
}

.kitchen-bar {
  position: sticky;
  top: var(--f-bar-top);
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-4);
  align-items: center;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
}

@media (max-width: 1024px) {
  .kitchen-bar {
    position: static;
  }
}

.bar-group {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.bar-label {
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--text-muted));
}

.kitchen-toc {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  font-size: var(--type-control-m);
  font-weight: 700;
}

.kitchen-toc a {
  text-decoration: none;
  padding-block: var(--space-1);
}

.kitchen-toc a:hover {
  text-decoration: underline;
}

.f-section {
  display: grid;
  gap: var(--space-4);
  scroll-margin-top: calc(var(--f-bar-top) + 6rem);
}

.section-head-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.section-title {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.f-intro {
  margin: 0;
  max-width: 65ch;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.f-group {
  display: grid;
  gap: var(--space-3);
}

.f-group-title {
  margin: 0;
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--text-muted));
}

/* Swatches */
.swatch-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: var(--space-3);
}

.swatch {
  display: flex;
  flex-direction: column;
  text-align: start;
  padding: var(--space-2);
  gap: var(--space-2);
  border: 0;
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
  color: hsl(var(--neutral-light));
  transition: background-color var(--dur-snap) var(--ease-out-soft), transform 90ms var(--ease-out-soft);
}

.swatch:hover {
  background: hsl(var(--surface-raised));
}

.swatch:active {
  transform: scale(0.98);
}

.swatch-chip {
  position: relative;
  width: 100%;
  height: 4rem;
  border-radius: calc(var(--radius-m) - var(--space-2));
  overflow: hidden;
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

.swatch-chip.is-checker {
  background-image:
    linear-gradient(45deg, hsl(var(--neutral-light) / 10%) 25%, transparent 25%),
    linear-gradient(-45deg, hsl(var(--neutral-light) / 10%) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, hsl(var(--neutral-light) / 10%) 75%),
    linear-gradient(-45deg, transparent 75%, hsl(var(--neutral-light) / 10%) 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
}

.swatch-fill {
  position: absolute;
  inset: 0;
}

.swatch-body {
  display: grid;
  gap: 0.1rem;
  padding-inline: var(--space-1);
  padding-block-end: var(--space-1);
}

.swatch-name {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--type-control-m);
  font-weight: 700;
}

.swatch-copied {
  color: hsl(var(--aqua));
  font-size: var(--type-label);
  font-weight: 700;
}

.swatch-token {
  font-size: var(--type-control-s);
  color: hsl(var(--link));
}

.swatch-raw {
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
  font-variant-numeric: tabular-nums;
  word-break: break-word;
}

.swatch-note {
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
}

/* Contrast cards */
.contrast-surface-card {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.contrast-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}

.contrast-sample {
  flex: 1 1 16rem;
  font-size: var(--type-body);
  font-weight: 600;
}

.contrast-token {
  font-size: var(--type-control-s);
  color: hsl(var(--text-muted));
}

.contrast-badge {
  padding: 0.15rem var(--space-2);
  border-radius: 9999px;
  font-size: var(--type-label);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: hsl(var(--danger) / 22%);
  color: hsl(var(--danger));
}

.contrast-badge.is-pass {
  background: hsl(var(--aqua) / 20%);
  color: hsl(var(--aqua));
}

/* Sync tones */
.sync-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: var(--space-2);
}

.sync-chip {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0 var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.sync-dot {
  grid-row: span 2;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 50%;
  background: var(--sync-tone);
}

.sync-label {
  font-size: var(--type-control-m);
  font-weight: 700;
  color: var(--sync-tone);
}

.sync-note {
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
}

/* Tag category compare */
.tag-compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: var(--space-3);
}

.tag-panel {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-m);
}

.tag-panel.is-page {
  background: hsl(var(--compl-background));
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

.tag-panel.is-raised {
  background: hsl(var(--surface-raised));
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.tag-sample {
  font-size: var(--type-body);
  font-weight: 700;
}

.tag-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
}

/* Type scale */
.type-list {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.type-row {
  display: grid;
  grid-template-columns: minmax(9rem, 11rem) minmax(0, 1fr) minmax(8rem, 14rem);
  align-items: baseline;
  gap: var(--space-2) var(--space-4);
  padding-block: var(--space-2);
}

.type-meta {
  display: grid;
  gap: 0.1rem;
}

.type-role-name {
  font-size: var(--type-control-m);
  font-weight: 700;
}

.type-meta code {
  font-size: var(--type-label);
  color: hsl(var(--link));
}

.type-specs {
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
}

.type-sample {
  min-width: 0;
  overflow-wrap: break-word;
}

.type-sample.is-muted {
  color: hsl(var(--text-muted));
}

.type-use {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

/* Surfaces */
.surface-stage {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: var(--space-3);
}

.surface-card {
  display: grid;
  gap: var(--space-2);
  align-content: start;
  padding: var(--space-4);
  border-radius: var(--radius-m);
}

.lvl-page {
  background: var(--sky);
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

.lvl-surface {
  background: hsl(var(--surface));
}

.lvl-sunken {
  margin-top: var(--space-2);
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  box-shadow: var(--sunk);
  display: grid;
  gap: var(--space-1);
}

.surface-float-host {
  position: relative;
  display: grid;
  padding: var(--space-3);
  border-radius: var(--radius-m);
  overflow: hidden;
  align-content: center;
}

.surface-float-bg {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 20% 25%, hsl(var(--primary-dark)), transparent 55%),
    radial-gradient(circle at 80% 75%, hsl(var(--aqua)), transparent 55%),
    linear-gradient(135deg, hsl(var(--lux) / 60%), hsl(var(--compl)));
}

.lvl-float {
  position: relative;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
}

.surface-level {
  font-size: var(--type-heading);
  font-weight: 700;
}

.surface-note {
  margin: 0;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.lit-inv-tile .surface-note {
  color: hsl(var(--accent) / 80%);
}

.lit-tile .surface-note {
  color: hsl(var(--neutral-light) / 90%);
}

.surface-extras {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: var(--space-3);
}

.extra-tile {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-4);
}

/* Spacing */
.space-list {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.space-row {
  display: grid;
  grid-template-columns: 6rem 7rem minmax(4rem, 8rem) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
}

.space-token {
  font-size: var(--type-control-s);
  color: hsl(var(--link));
}

.space-value {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
  font-variant-numeric: tabular-nums;
}

.space-bar-track {
  display: flex;
  align-items: center;
  height: 1.25rem;
}

.space-bar {
  display: block;
  height: 0.75rem;
  border-radius: 9999px;
  background: var(--primary-gradient);
}

.space-use {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.inset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.inset-demo {
  display: grid;
  gap: var(--space-1);
  justify-items: start;
}

.inset-label {
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--text-muted));
}

.inset-pill {
  display: inline-flex;
  align-items: center;
  border-radius: 9999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  font-weight: 700;
}

/* Sizes */
.size-list {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.size-row {
  display: grid;
  grid-template-columns: 9rem minmax(8rem, 10rem) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
}

.size-meta {
  display: grid;
  gap: 0.1rem;
}

.size-label {
  font-size: var(--type-control-m);
  font-weight: 700;
}

.size-meta code {
  font-size: var(--type-label);
  color: hsl(var(--link));
}

.size-track {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 44px;
}

.size-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-inline: var(--space-2);
  border-radius: 9999px;
  background: var(--fill-tonal);
  box-shadow: inset 0 0 0 1px hsl(var(--primary-light) / 45%);
  font-size: var(--type-label);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.touch-guide {
  position: absolute;
  inset-inline-start: 0;
  width: 44px;
  height: 44px;
  border: 1px dashed hsl(var(--aer) / 50%);
  border-radius: 50%;
  pointer-events: none;
}

.size-note {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

/* Radii */
.radii-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--space-3);
}

.radius-card {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.radius-sample {
  height: 3.5rem;
  background: var(--fill-tonal);
  box-shadow: inset 0 0 0 1.5px hsl(var(--primary-light) / 65%);
}

.radius-token {
  font-size: var(--type-control-s);
  color: hsl(var(--link));
}

.radius-val {
  font-size: var(--type-meta);
  font-weight: 700;
}

.radius-use {
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
}

.concentric-controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.concentric-compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: var(--space-3);
}

.concentric-pair {
  display: grid;
  gap: var(--space-2);
}

.concentric-caption {
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--text-muted));
}

.concentric-outer {
  background: hsl(var(--surface));
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light) / 14%);
}

.concentric-outer.is-mismatch {
  box-shadow: inset 0 0 0 1px hsl(var(--danger) / 55%);
}

.concentric-inner {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 3.5rem;
  background: var(--fill-tonal);
  font-size: var(--type-control-m);
  font-weight: 700;
}

/* Motion */
.motion-list {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.motion-row {
  display: grid;
  grid-template-columns: minmax(12rem, 18rem) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
}

.motion-meta {
  display: grid;
  gap: 0.1rem;
}

.motion-meta code {
  font-size: var(--type-control-s);
  color: hsl(var(--link));
}

.motion-sub {
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--text-muted));
}

.motion-use {
  font-size: var(--type-label);
  color: hsl(var(--text-muted));
}

.motion-track {
  position: relative;
  display: flex;
  align-items: center;
  height: var(--size-l);
  padding: var(--space-1);
  border: 0;
  border-radius: 9999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  container-type: inline-size;
}

.motion-ball {
  width: calc(var(--size-l) - var(--space-2));
  height: calc(var(--size-l) - var(--space-2));
  border-radius: 50%;
  background: var(--primary-gradient);
  box-shadow: var(--lit);
  transform: translateX(0);
  transition-property: transform;
}

.motion-ball.is-end {
  transform: translateX(calc(100cqi - var(--size-l)));
}

/* Layers */
.layers-stack {
  display: grid;
  gap: var(--space-2);
}

.layer-card {
  display: grid;
  grid-template-columns: minmax(10rem, 14rem) minmax(8rem, 12rem) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-3) var(--space-4);
  margin-inline-start: calc((4 - var(--depth)) * var(--space-3));
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
  box-shadow: inset 0 0 0 1px hsl(var(--line));
}

.layer-name {
  font-size: var(--type-control-m);
  font-weight: 700;
}

.layer-card code {
  font-size: var(--type-control-s);
  color: hsl(var(--link));
}

.layer-note {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

@media (max-width: 720px) {
  .type-row,
  .space-row,
  .size-row,
  .motion-row,
  .layer-card {
    grid-template-columns: 1fr;
    gap: var(--space-1);
  }

  .layer-card {
    margin-inline-start: 0;
  }
}
</style>
