<route>
name: kitchencontrols
meta:
  title: Controls kitchen
</route>

<script setup lang="ts">
import { ignite } from '@/modules/ignite'
// Every control kind in Tanaka as the design system (docs/design-system.md)
// defines it, drawn from the real classes and components, so a change to the
// core shows here at once. Each specimen has an id (B1, I2...) for notes.
// - core: the shared classes from base.css, exactly as the app uses them.
// - component: the real component.
//
// Hover, press and focus cannot be forced from CSS. The state bar adds
// .kc-hover, .kc-press and .kc-focus to every control on the page; the
// unscoped block at the end mirrors the core rules for them.
import { computed, provide, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import FavoriteStudy from '@/devtools/favoriteStudy.vue'
import MeterStudy from '@/devtools/meterStudy.vue'
import KitchenSpec from '@/devtools/kitchenSpec.vue'
import KitchenTarget from '@/devtools/kitchenTarget.vue'
import { kitchenKey, type Backdrop, type ForcedState } from '@/devtools/kitchenState'
import { preferences } from '@/modules/interfaceSettings'
import type { SearchRating } from '@/modules/searchQuery'

import backIcon from '@/assets/gallery/back.svg'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import copyLinkIcon from '@/assets/gallery/copy-link.svg'
import chevronIcon from '@/assets/gallery/chevron.svg'
import layoutIcon from '@/assets/gallery/layout.svg'
import languageIcon from '@/assets/gallery/language.svg'
import moreIcon from '@/assets/search/more.svg'

const forced = ref<ForcedState>('live')
const backdrop = ref<Backdrop>('sky')
const boxes = ref(false)
const notes = useLocalStorage<Record<string, string>>('tanaka-kitchen-controls-notes', {})
provide(kitchenKey, { forced, backdrop, boxes, notes })

const forcedStates = ['live', 'hover', 'press', 'focus', 'disabled'] as const
const backdrops = ['sky', 'surface', 'photo'] as const

const noteCount = computed(() => Object.keys(notes.value).length)
const copied = ref(false)
async function copyNotes() {
  const text = Object.entries(notes.value)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([id, note]) => `- **${id}**: ${note.trim().replace(/\n+/g, ' ')}`)
    .join('\n')
  await navigator.clipboard.writeText(text)
  copied.value = true
  setTimeout(() => (copied.value = false), 1600)
}
function clearNotes() {
  if (confirm('Remove every note on this page?')) notes.value = {}
}

// Live state for the interactive specimens
const shape = ref<'original' | 'square'>('square')
const mode = ref<'off' | 'blur' | 'on'>('blur')
const section = ref<'tags' | 'criteria' | 'sorting'>('tags')
const sort = ref('newest')
const menuScope = ref('danbooru')
const menuScopes = [{ value: 'all', label: 'All boards' }, { value: 'danbooru', label: 'Danbooru' }, { value: 'konachan', label: 'Konachan' }]
const pinned = ref(true)
const favorite = ref(false)
const translated = ref(true)
const modeOpen = ref<'pin' | 'search'>('pin')
const choice = ref<'system' | 'on' | 'off'>('system')
const lighting = computed({
  get: () => preferences.value.lighting,
  set: (value: boolean) => { preferences.value = { ...preferences.value, lighting: value } }
})
const motion = computed({
  get: () => preferences.value.motion,
  set: (value) => { preferences.value = { ...preferences.value, motion: value } }
})
const transparency = computed({
  get: () => preferences.value.transparency,
  set: (value) => { preferences.value = { ...preferences.value, transparency: value } }
})
const contrast = computed({
  get: () => preferences.value.contrast,
  set: (value) => { preferences.value = { ...preferences.value, contrast: value } }
})
const ratings = ref<SearchRating[]>(['safe', 'sensitive'])
const blurred = ref<SearchRating[]>(['questionable', 'explicit'])
const panel = ref('facts')
const factsOpen = ref(false)
const accountOpen = ref(false)
const columns = ref(5)
const sensitivity = ref(1)
const checked = ref(true)
const offline = ref('wifi')

function toggleFavorite(event: MouseEvent) {
  favorite.value = !favorite.value
  ignite(event.currentTarget as HTMLElement, favorite.value)
}

const sections = [
  ['target', 'Foundations'], ['buttons', 'Text buttons'], ['icons', 'Icon buttons'], ['choices', 'Toggles and choices'],
  ['chips', 'Chips'], ['triggers', 'Triggers'], ['nav', 'Navigation and rows'], ['fields', 'Fields'], ['keys', 'Keycaps']
] as const
</script>

<template>
  <div class="page page-wide kitchen">
    <header class="page-header">
      <h1 class="page-title grad-type">Controls kitchen</h1>
      <p class="page-subtitle">
        Every control kind as the design system defines it, drawn from the real classes and components. Each variant
        has an id for notes. <strong>core</strong> uses the shared classes from base.css, <strong>component</strong> is
        the real component.
        The measured box is in px: width×height, padding, corner radius, font size/weight and the gap to its siblings.
      </p>
    </header>

    <!-- The state bar: forced state, backdrop, the app's interface settings and notes -->
    <div class="kitchen-bar glass-rim">
      <div class="bar-group">
        <span class="bar-label">State</span>
        <div v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Forced state">
          <button v-for="state in forcedStates" :key="state" type="button" role="radio" :aria-checked="forced === state" @click="forced = state">{{ state }}</button>
        </div>
      </div>
      <div class="bar-group">
        <span class="bar-label">Backdrop</span>
        <div v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Backdrop">
          <button v-for="value in backdrops" :key="value" type="button" role="radio" :aria-checked="backdrop === value" @click="backdrop = value">{{ value }}</button>
        </div>
      </div>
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
      <div class="bar-group bar-end">
        <button type="button" class="button button-m" :aria-pressed="boxes" @click="boxes = !boxes">Boxes</button>
        <button type="button" class="button button-m button-primary" :disabled="!noteCount" @click="copyNotes">
          {{ copied ? 'Copied' : `Copy notes (${noteCount})` }}
        </button>
        <button type="button" class="button button-m button-quiet button-danger" :disabled="!noteCount" @click="clearNotes">Clear</button>
      </div>
    </div>

    <p class="bar-hint">Lighting, transparency, contrast and motion are your real interface settings. Forced states add the hover, press and focus look without the pointer; live components only show their core parts forced.</p>

    <nav class="kitchen-toc" aria-label="Kinds">
      <a v-for="[key, label] in sections" :key="key" :href="`#${key}`">{{ label }}</a>
    </nav>

    <KitchenTarget />

    <!-- Text buttons -->
    <section id="buttons" class="kind">
      <h2 class="section-title">Text buttons</h2>
      <p class="kind-intro">
        One core family: tonal, primary, quiet and danger, in l, m, s and xs. Text that acts is a quiet button and
        lights like any other; <code>.button-hang</code> lets its shape spill into the margin so its text lines up.
      </p>
      <div class="specs">
        <KitchenSpec id="B1" name="Variants" origin="core" :where="['index.vue Load more', 'theHeader Sign in', 'addToAlbum Cancel']">
          <button type="button" class="button">Load more</button>
          <button type="button" class="button button-primary">Sign in</button>
          <button type="button" class="button button-quiet">Cancel</button>
        </KitchenSpec>
        <KitchenSpec id="B2" name="Danger: quiet and filled" origin="core" :where="['boardSettings Remove board', 'commentItem confirm Delete', 'viewerSettings Reset']">
          <button type="button" class="button button-quiet button-m button-danger">Remove board</button>
          <button type="button" class="button button-m button-danger">Delete</button>
        </KitchenSpec>
        <KitchenSpec id="B3" name="Sizes l, m, s, xs" origin="core" :where="['base.css .button-m, -s, -xs']">
          <button type="button" class="button">Large</button>
          <button type="button" class="button button-m">Medium</button>
          <button type="button" class="button button-s">Small</button>
          <button type="button" class="button button-xs">XS</button>
        </KitchenSpec>
        <KitchenSpec id="B4" name="Quiet text actions" origin="core" :where="['commentItem Reply, Delete', 'postCommentList Show earlier', 'postInfoTools resolution']">
          <div class="kc-column">
            <p class="kc-prose">A comment's text sits here, and its actions line up under it.</p>
            <div class="kc-row">
              <button type="button" class="button button-quiet button-s button-hang">Reply</button>
              <button type="button" class="button button-quiet button-s button-danger">Delete</button>
            </div>
          </div>
        </KitchenSpec>
        <KitchenSpec id="B5" name="Shortcut hint in a button" origin="core" :where="['searchPanel']">
          <button type="button" class="button button-quiet button-xs" aria-pressed="true">Unblurred <kbd>B</kbd></button>
        </KitchenSpec>
        <KitchenSpec id="B6" name="Block button" origin="core" :where="['auth submit', 'guest Sign in']">
          <div class="kc-column">
            <button type="button" class="button button-primary button-block">Sign in</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="B7" name="Links" origin="core" :where="['dtext', 'postInfoFacts source', 'auth switch']">
          <p class="kc-prose">Links that lead somewhere only <a href="#B7">underline on hover</a>, in <code>--link</code>.</p>
        </KitchenSpec>
      </div>
    </section>

    <!-- Icon buttons -->
    <section id="icons" class="kind">
      <h2 class="section-title">Icon buttons</h2>
      <p class="kind-intro">
        Round core buttons, tonal, quiet or glass. Quiet ones that sit close together become one
        <code>.button-group</code> pill, so two round highlights never touch.
      </p>
      <div class="specs">
        <KitchenSpec id="I1" name="Quiet, tonal and small" origin="core" :where="['tagWiki back, close', 'postNavigation', 'searchPanel criteria']">
          <button type="button" class="button button-quiet button-icon" aria-label="Back"><img :src="backIcon" alt=""></button>
          <button type="button" class="button button-icon button-m" aria-label="Next"><img :src="chevronIcon" alt=""></button>
          <button type="button" class="button button-quiet button-icon button-m" aria-label="Options"><img :src="moreIcon" alt="" class="kc-1rem"></button>
        </KitchenSpec>
        <KitchenSpec id="I2" name="Button group" origin="core" :where="['postInfoTags tag tools', 'viewerOrder up and down']">
          <div class="kc-row">
            <span>Tags</span>
            <div class="button-group">
              <button type="button" class="button button-quiet button-icon button-s" aria-label="Up"><img :src="chevronIcon" alt="" class="kc-up"></button>
              <button type="button" class="button button-quiet button-icon button-s" aria-label="Down"><img :src="chevronIcon" alt="" class="kc-down"></button>
            </div>
          </div>
        </KitchenSpec>
        <KitchenSpec id="I3" name="Glass over a picture" origin="core" stage="photo" :where="['[id].vue Post information, Fit image', 'artistCommentary translation', 'profileFavorite']">
          <button type="button" class="button glass button-icon" aria-label="Information"><img :src="moreIcon" alt=""></button>
          <button type="button" class="button glass button-icon button-m" :aria-pressed="translated" aria-label="Translation" @click="translated = !translated"><img :src="languageIcon" alt=""></button>
          <button type="button" class="button glass button-icon" :aria-pressed="favorite" aria-label="Favorite" @click="toggleFavorite">
            <FavoriteStar />
          </button>
        </KitchenSpec>
        <KitchenSpec id="I4" name="Mode pill" origin="core" :where="['theHeader mode toggles', 'theMobileInterface Home']">
          <div class="tanaka-floating-pill tanaka-floating-pill-flex-layout">
            <div v-thumb="'[aria-expanded=true], [aria-pressed=true]'" class="tanaka-mode-toggles on-gradient">
              <button type="button" class="button button-quiet button-icon" :aria-expanded="modeOpen === 'pin'" aria-label="Pinned" @click="modeOpen = 'pin'"><Icon name="mode-pin" /></button>
              <button type="button" class="button button-quiet button-icon" :aria-expanded="modeOpen === 'search'" aria-label="Search" @click="modeOpen = 'search'"><Icon name="mode-search" /></button>
            </div>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Toggles and choices -->
    <section id="choices" class="kind">
      <h2 class="section-title">Toggles and choices</h2>
      <p class="kind-intro">
        One thing on or off is <code>aria-pressed</code> with the wine tint (sunset on glass); a chip that checks on
        and off holds a small checkbox instead (<code>.chip-check</code>). One of a few short options
        is a segmented control or a StateSwitch; options that want a description are a RadioList, always stacked.
        Every track is sunk.
      </p>
      <div class="specs">
        <KitchenSpec id="G1" name="Toggle button and filter chip" origin="core" :where="['searchPanel Pin', 'shortcutEditor Modified']">
          <button type="button" class="button button-m" :aria-pressed="pinned" @click="pinned = !pinned"><Icon name="mode-pin" />Pinned</button>
          <label class="chip chip-check"><input v-model="pinned" type="checkbox"> Modified</label>
        </KitchenSpec>
        <KitchenSpec id="S1" name="Segmented and PreferenceChoice" origin="component" :where="['preferenceChoice.vue', 'searchPanel tabs', 'viewerSettings panels']">
          <div class="kc-column stack">
            <PreferenceChoice v-model="choice" label="Example" :options="(['system', 'on', 'off'] as const)" />
            <div v-thumb class="segmented segmented-s" role="tablist" aria-label="Search">
              <button type="button" role="tab" :aria-selected="section === 'tags'" @click="section = 'tags'">Tags</button>
              <button type="button" role="tab" :aria-selected="section === 'criteria'" @click="section = 'criteria'">Criteria</button>
              <button type="button" role="tab" :aria-selected="section === 'sorting'" @click="section = 'sorting'">Sorting</button>
            </div>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S2" name="StateSwitch" origin="component" :where="['galleryAppearance Shape', 'every Off/On setting']">
          <div class="kc-column stack kc-start">
            <StateSwitch v-model="shape" :options="[{ value: 'original', label: 'Original' }, { value: 'square', label: 'Square' }]" label="Shape" />
            <StateSwitch v-model="mode" :options="[{ value: 'off', label: 'Off' }, { value: 'blur', label: 'Blur' }, { value: 'on', label: 'On' }]" label="Rating">
              <template #icon="{ value }"><RatingStateIcon :state="value" /></template>
            </StateSwitch>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S3" name="Rating strip, include and blur" origin="component" wide :where="['searchPanel rating', 'galleryAppearance blur']">
          <RatingStrip v-model="ratings" kind="include" />
          <RatingStrip v-model="blurred" kind="blur" />
        </KitchenSpec>
        <KitchenSpec id="S4" name="RadioList, m and s" origin="component" :where="['offlineSettings mode', 'tagSearch sort']">
          <div class="kc-row kc-top">
            <RadioList v-model="offline" label="Offline" :options="[{ value: 'off', label: 'Off', description: 'Nothing is saved.' }, { value: 'wifi', label: 'On Wi-Fi', description: 'Saves while on Wi-Fi.' }, { value: 'always', label: 'Always' }]" />
            <RadioList v-model="sort" size="s" label="Sort" :options="[{ value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }, { value: 'score', label: 'Highest score' }]" />
          </div>
        </KitchenSpec>
        <KitchenSpec id="X1" name="Checkbox" origin="core" :where="['auth Remember me', 'viewerSettings', 'offlineSettings originals']">
          <div class="kc-column stack">
            <label class="check"><input v-model="checked" type="checkbox">Remember me</label>
            <label class="check"><input type="checkbox">Unchecked, a faint tick on hover</label>
            <label class="check"><input type="checkbox" disabled>Disabled</label>
          </div>
        </KitchenSpec>
        <KitchenSpec id="R1" name="Slider" origin="component" :where="['tagSearch thumbnails', 'viewerSettings column width', 'mouse wheel sensitivity']">
          <div class="kc-column stack">
            <RangeSlider v-model="columns" :min="1" :max="8" dots label="Per row" />
            <RangeSlider v-model="sensitivity" :min="0.2" :max="3" :step="0.1" label="Sensitivity" />
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Chips -->
    <section id="chips" class="kind">
      <h2 class="section-title">Chips</h2>
      <p class="kind-intro">Tokens only: a filter, a label, a quick suggestion or a filter toggle. A choice between panels is segmented, never chips. A filter toggle holds a small checkbox at its start, so it reads apart from chips that only inform or act.</p>
      <div class="specs">
        <KitchenSpec id="C1" name="Chips" origin="core" :where="['boardSettings suggested boards', 'shortcutEditor lookup']">
          <button type="button" class="chip">+ Danbooru</button>
          <button type="button" class="chip">⌘K ×</button>
          <button type="button" class="chip" disabled>busy</button>
        </KitchenSpec>
        <KitchenSpec id="C2" name="Filter toggle chips" origin="core" :where="['shortcutEditor Modified', 'search panel criteria']">
          <label class="chip chip-check"><input type="checkbox" checked> png</label>
          <label class="chip chip-check"><input type="checkbox"> gif</label>
          <label class="chip chip-check" style="--chip-size: var(--size-s); --box: 0.85rem; min-height: var(--size-s); font-size: var(--type-control-s)"><input type="checkbox" checked> Danbooru 30</label>
        </KitchenSpec>
      </div>
    </section>

    <!-- Triggers and disclosures -->
    <section id="triggers" class="kind">
      <h2 class="section-title">Triggers and disclosures</h2>
      <p class="kind-intro">
        Things that open a popout or expand in place. One chevron turns with <code>aria-expanded</code> or an open
        details. A select is a core trigger around a native select, so it lights and keeps the native picker; a
        choice that needs more than words (icons, groups, counts, an action) is a PopMenu.
      </p>
      <div class="specs">
        <KitchenSpec id="D1" name="Triggers" origin="core" :where="['base.css .trigger', 'galleryOptions', 'theHeader account']">
          <button type="button" class="trigger" :aria-expanded="accountOpen" @click="accountOpen = !accountOpen">Layout <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
          <button type="button" class="trigger trigger-large">Large</button>
        </KitchenSpec>
        <KitchenSpec id="D2" name="Glass trigger" origin="core" stage="photo" :where="['galleryOptions trigger', 'postInfoFacts facts pill']">
          <button type="button" class="trigger glass" :aria-expanded="factsOpen" @click="factsOpen = !factsOpen"><img :src="layoutIcon" alt="" class="kc-11">5 <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
        </KitchenSpec>
        <KitchenSpec id="D3" name="Select" origin="core" :where="['tagSearch board', 'offlineSettings limit', 'addToAlbum album']">
          <span class="trigger select">
            <select aria-label="Board"><option>Danbooru</option><option>Konachan</option><option>Testbooru</option></select>
            <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </span>
          <span class="trigger select select-s">
            <select aria-label="Sort by"><option>Newest</option><option>Score</option><option>Favorites</option></select>
            <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </span>
        </KitchenSpec>
        <KitchenSpec id="D4" name="Details" origin="core" :where="['commentItem quote', 'boardSettings permissions', 'tagWiki old links']">
          <details class="kc-details">
            <summary class="trigger trigger-s">Quoting kotone <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
            <p class="kc-prose">The quoted text.</p>
          </details>
        </KitchenSpec>
        <KitchenSpec id="D5" name="Pop menu" origin="component" :where="['popMenu.vue', 'search panel scope', 'search panel Add criterion']">
          <PopMenu label="Search in">
            <template #trigger="{ id: menuId, open }">
              <button type="button" class="trigger" aria-haspopup="menu" :aria-expanded="open" :popovertarget="menuId">
                {{ menuScopes.find((item) => item.value === menuScope)?.label }}
                <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </button>
            </template>
            <p class="tag-category-title pop-menu-label" aria-hidden="true">Boards</p>
            <button
              v-for="item in menuScopes"
              :key="item.value"
              type="button"
              class="list-row pop-menu-item"
              role="menuitemradio"
              tabindex="-1"
              :aria-checked="item.value === menuScope"
              @click="menuScope = item.value"
            ><Icon name="page-boards" /><span>{{ item.label }}</span></button>
          </PopMenu>
        </KitchenSpec>
      </div>
    </section>

    <!-- Tiles, navigation and rows -->
    <section id="nav" class="kind">
      <h2 class="section-title">Tiles, navigation and rows</h2>
      <p class="kind-intro">
        The sun marks the current place everywhere, with no accent colour on the link. Rows are core list rows with
        gaps between them and no dividers; a keyboard-chosen option lights like a hovered one.
      </p>
      <div class="specs">
        <KitchenSpec id="A1" name="Tile actions" origin="core" wide :where="['postInfoActions']">
          <div class="kc-tiles tile-grid" data-spotlight>
            <button type="button" class="tile-action"><img :src="shareIcon" alt="">Share</button>
            <button type="button" class="tile-action" aria-expanded="false"><img :src="albumIcon" alt="">Add to Album</button>
            <button type="button" class="tile-action" :aria-pressed="favorite" @click="toggleFavorite">
              <FavoriteStar />
              Favorite
            </button>
            <button type="button" class="tile-action"><img :src="copyLinkIcon" alt="">Copy link</button>
            <button type="button" class="tile-action" disabled><Icon name="gallery-board" />Disabled</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="A2" name="Favorites · Activation" origin="component" wide>
          <FavoriteStudy />
        </KitchenSpec>
        <KitchenSpec id="N1" name="Header navigation" origin="component" wide :where="['navigation.vue']">
          <Navigation />
        </KitchenSpec>
        <KitchenSpec id="N3" name="Recents · Divergence meter" origin="component" wide>
          <MeterStudy />
        </KitchenSpec>
        <KitchenSpec id="N2" name="Setting link" origin="component" :where="['settingLink.vue']">
          <div class="kc-column">
            <SettingLink section="controls" panel="mouse" setting="wheel" label="Wheel" value="zoom" />
          </div>
        </KitchenSpec>
        <KitchenSpec id="L1" name="List rows" origin="core" :where="['recents', 'boardSettings', 'commandPalette', 'tagSearch suggestions']">
          <ul class="list kc-column">
            <li class="list-row"><a href="#L1" class="list-main"><span class="list-title">1girl solo</span><span class="list-meta">2 hours ago</span></a></li>
            <li class="list-row"><a href="#L1" class="list-main"><span class="list-title">landscape</span><span class="list-meta">Yesterday</span></a></li>
          </ul>
        </KitchenSpec>
      </div>
    </section>

    <!-- Fields -->
    <section id="fields" class="kind">
      <h2 class="section-title">Text fields</h2>
      <p class="kind-intro">
        Single-line fields are pills, multi-line ones rounded with the same radius, text at 1rem. Labels sit
        <code>--space-1</code> above and line up with the text inside (<code>--inset-*</code>). The search field is
        the one light surface.
      </p>
      <div class="specs">
        <KitchenSpec id="F1" name="Field with label" origin="core" :where="['auth', 'boardSettings', 'addToAlbum', 'vaultUnlock']">
          <div class="kc-column stack">
            <label class="field">Username<input placeholder="kotone" autocomplete="off"></label>
            <label class="field">Note<textarea rows="2" placeholder="Two lines"></textarea></label>
          </div>
        </KitchenSpec>
        <KitchenSpec id="F2" name="Number with a unit" origin="core" :where="['tagSearch minimum size']">
          <label class="field">Width<span class="field-box"><input type="number" placeholder="Any"><span>px</span></span></label>
        </KitchenSpec>
      </div>
    </section>

    <!-- Keycaps -->
    <section id="keys" class="kind">
      <h2 class="section-title">Keycaps</h2>
      <p class="kind-intro">An inert label in three sizes. A button that holds caps is a core quiet size-s button, concentric with them.</p>
      <div class="specs">
        <KitchenSpec id="K1" name="Inline, s and l" origin="core" :where="['appTooltip', 'shortcutEditor rows', 'shortcutEditor capture']">
          <span class="kc-keys"><kbd>G</kbd><kbd>⌘</kbd></span>
          <span class="kc-keys"><kbd class="key-s">G</kbd><kbd class="key-s">Ctrl</kbd></span>
          <span class="kc-keys"><kbd class="key-l">⇧</kbd><kbd class="key-l">X</kbd></span>
        </KitchenSpec>
        <KitchenSpec id="K2" name="Key button" origin="core" :where="['shortcutEditor bindings']">
          <button type="button" class="button button-quiet button-s kc-key" aria-label="Edit G then P"><kbd>G</kbd><small>then</small><kbd>P</kbd></button>
        </KitchenSpec>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* Page chrome */
.kitchen {
  --kc-bar-top: calc(var(--header-bottom) + 0.5rem);
}

.kitchen-bar {
  position: sticky;
  top: var(--kc-bar-top);
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.25rem;
  margin-block-end: 0.75rem;
  padding: 0.5rem 0.75rem;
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
  flex-wrap: wrap;
  min-width: 0;
  align-items: center;
  gap: 0.5rem;
}

@media (max-width: 24rem) {
  .bar-group :deep(.segmented-s > button) { min-width: 0; }
}

.bar-end {
  margin-inline-start: auto;
}

.bar-label {
  color: hsl(var(--text-muted));
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.bar-hint {
  max-width: 48rem;
  margin: 0 0 1rem;
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
}

.kitchen-toc {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.9rem;
  margin-block-end: 2rem;
  font-size: 0.85rem;
  font-weight: 700;
}

.kitchen-toc a {
  color: hsl(var(--primary-text));
  text-decoration: none;
}

.kind {
  margin-block-end: 3rem;
  scroll-margin-top: calc(var(--kc-bar-top) + 9rem);
}

.kind-intro {
  max-width: 48rem;
  margin: 0 0 1rem;
  color: hsl(var(--text-muted));
  font-size: 0.9rem;
  line-height: 1.5;
}

.specs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
  gap: 1rem;
}

.problems {
  display: grid;
  gap: 0.75rem;
  max-width: 56rem;
  margin: 0;
  padding-inline-start: 1.25rem;
  font-size: 0.9rem;
  line-height: 1.55;
}

.problems a {
  color: hsl(var(--primary-text));
}

/* Helpers for specimens */
.kc-column {
  width: 100%;
}

.kc-prose {
  margin: 0;
}

.kc-flip {
  transform: scaleX(-1);
}

.kc-down {
  rotate: -90deg;
}

.kc-up {
  rotate: 90deg;
}

.button img.kc-1rem,
.kc-1rem {
  width: 1rem;
  height: 1rem;
}

.button img.kc-125 {
  width: 1.25rem;
  height: 1.25rem;
}

.kc-11 {
  width: 1.1rem;
}

.button img.kc-zoom-icon {
  width: 1.1rem;
  height: 1.1rem;
}

.kc-keys {
  display: inline-flex;
  gap: var(--space-1);
}

.kc-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.kc-start {
  justify-items: start;
}

.kc-top {
  align-items: start;
  flex-wrap: wrap;
}

.kc-tiles { width: min(100%, 21.5rem); }

.kc-details {
  display: grid;
  gap: var(--space-2);
}

.kc-key {
  --key-gap: 0.15rem;
  gap: var(--space-1);
  padding-inline: var(--key-gap);
  border-radius: calc(var(--radius-xs) + var(--key-gap));
}

.kc-key kbd {
  --key-size: calc(var(--size-s) - 2 * var(--key-gap));
}

.kc-key small {
  color: hsl(var(--text-muted));
}

</style>

<style>
/* Forced states (pages/kitchen/controls.vue): mirrors of the hover, press and
   focus rules for the core classes in base.css, and the global focus outline
   for everything else. Kept unscoped so they reach live components. */
.spec-stage :where(.kc-focus) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: 2px;
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row).kc-hover:not(:disabled) {
  --_layer: var(--layer-hover);
  --_halo: hsl(var(--neutral-light) / 12%);
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row).kc-hover:not(:disabled, [aria-checked='true'], [role='tab'][aria-selected='true'], [aria-current]:not([aria-current='false']))::after {
  opacity: 1;
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link).kc-press:not(:disabled) {
  --_layer: var(--layer-press);
  transform: scale(0.95);
}

.spec-stage .list-row.kc-press {
  --_layer: var(--layer-press);
}

/* Forced focus draws the global outline, inset on rows as in base.css */
.spec-stage .kc-focus {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: 2px;
}

.spec-stage :is(.list-row, [role='option']).kc-focus {
  outline-offset: -2px;
}

.spec-stage :is([aria-checked='true'], [role='tab'][aria-selected='true'], [aria-current]:not([aria-current='false'])):is(.kc-hover, .kc-press) {
  --_layer: transparent;
  --_halo: transparent;
  transform: none;
}

.spec-stage .button-primary.kc-hover:not(:disabled) {
  --g-top: hsl(var(--lux));
  --g-bot: hsl(4deg 80% 64%);
}

/* Base fields focus with the outline only */
.spec-stage :where(input:not([type='checkbox'], [type='radio'], [type='range']), select, textarea).kc-focus {
  background-color: hsl(var(--surface-sunken) / 80%);
}

/* Boxes: every control's border box */
.kc-boxes :is(button, a, input, select, textarea, summary, kbd, [role='option'], [role='separator']) {
  outline: 1px dashed hsl(var(--aer) / 75%) !important;
  outline-offset: 0 !important;
}
</style>
