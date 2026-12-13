<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import {
  actions, commentaryOpen, commentaryOriginal, factsMode, infoBlocks, infoColumnWidth,
  infoSide, infoWidth, originalFirst, relationsMode, resetPostViewer, stageGlow,
  swipeNavigation, tagOrder, tagSearchTools, visibleActions, visibleInfoBlocks,
  wheelZoom, zoomDial, type InfoBlockId
} from '@/modules/postViewer'
import { controls } from '@/modules/controls'
import { settingsLink, useSettingsPath } from '@/modules/settingsNavigation'
import { useRouter } from 'vue-router'
import { tagCategories } from '@/modules/tagCategories'
import ViewerOrder from './viewerOrder.vue'

const panels = {
  layout: 'Layout', stage: 'Stage', blocks: 'Blocks', actions: 'Actions',
  information: 'Information', relations: 'Related', tags: 'Tags'
}
const labels = { ...panels, navigation: 'Navigation' }
const actionLabels = { share: 'Share', album: 'Album', favorite: 'Favorite', 'copy-image': 'Copy image', 'copy-link': 'Copy link' }
const symbols = { share: '↗', album: '＋', favorite: '♥', 'copy-image': '▣', 'copy-link': '∞' }
const tagLabels = Object.fromEntries(tagCategories.map(tag => [tag.key, tag.label]))
const groups = computed(() => tagOrder.value.map(id => ({ id })))
const sides = ['left', 'right', 'below'] as const
const wheelModes = { auto: 'Auto', on: 'Zoom', off: 'Scroll' }
const router = useRouter()
const path = useSettingsPath()
const panel = computed<keyof typeof panels>({
  get: () => Object.hasOwn(panels, path.panel.value) ? path.panel.value as keyof typeof panels : 'layout',
  set: key => { void router.replace(settingsLink('viewer', key)) }
})
const target = (id: InfoBlockId) => id === 'navigation' ? 'blocks' : id
const hidden = computed(() => infoBlocks.value.find(item => item.id === panel.value && !item.visible))
const confirming = ref(false)
const editorPanel = ref<HTMLElement>()
const panelTabs = ref<HTMLElement>()
// A panel chosen from the preview may sit outside the scrolled selector.
// It scrolls only the selector, never the page, a frame after the route and
// the thumb settle.
watch(() => panel.value, async () => {
  await nextTick()
  requestAnimationFrame(() => {
    const box = panelTabs.value
    const tab = box?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!box || !tab) return
    const room = 36
    const start = tab.offsetLeft - room
    const end = tab.offsetLeft + tab.offsetWidth + room - box.clientWidth
    const behavior = document.documentElement.classList.contains('reduce-motion') ? 'instant' : 'smooth'
    if (start < box.scrollLeft) box.scrollTo({ left: start, behavior })
    else if (end > box.scrollLeft) box.scrollTo({ left: end, behavior })
  })
})

async function edit(key: keyof typeof panels) {
  await router.replace(settingsLink('viewer', key))
  await nextTick()
  if (window.matchMedia('(max-width: 800px)').matches) {
    editorPanel.value?.scrollIntoView({ block: 'nearest' })
  }
}
const id = useId()
</script>

<template>
  <section aria-label="Post viewer">
    <div class="page-title-row">
      <h2 class="section-title">Post viewer</h2>
      <button v-if="!confirming" class="button button-m button-quiet" @click="confirming = true">Reset viewer</button>
      <div v-else class="row">
        <button class="button button-m" @click="confirming = false">Cancel</button>
        <button class="button button-m button-danger" @click="resetPostViewer(); confirming = false">Reset</button>
      </div>
    </div>
    <div class="editor">
      <div>
        <div class="preview" :class="infoSide" :style="{ '--column': (infoColumnWidth / 80 * 100) + '%' }">
          <button class="stage" :class="{ glow: stageGlow }" :aria-pressed="panel === 'stage'" @click="edit('stage')">
            <img src="@/assets/tanaka.webp" alt="">
            <span>Stage</span>
            <small v-if="zoomDial">◉ 100%</small>
          </button>
          <div class="column">
            <button v-for="{ id } in visibleInfoBlocks" :key="id" :aria-pressed="panel === target(id)" @click="edit(target(id))">
              {{ labels[id] }}
              <span v-if="id === 'actions'" class="actions" aria-hidden="true">
                <i v-for="action in visibleActions" :key="action">{{ symbols[action] }}</i>
              </span>
              <span v-if="id === 'navigation'" aria-hidden="true">‹　3 / 8　›</span>
              <span v-if="id === 'information'" aria-hidden="true">
                <i v-for="n in (commentaryOpen ? 4 : 1)" :key="n" class="line" />
                <i class="facts" :class="{ expanded: factsMode === 'always' }" />
              </span>
              <span v-if="id === 'relations'" aria-hidden="true">{{ relationsMode === 'graph' ? '●─◎─●' : '▣ ▣ ▣' }}</span>
              <span v-if="id === 'tags'" class="tags" aria-hidden="true">
                <i v-for="key in tagOrder" :key="key" :class="'tag-' + key" />
                <b v-if="tagSearchTools">±</b>
              </span>
            </button>
            <button v-if="!visibleInfoBlocks.length" @click="edit('blocks')">Show blocks</button>
          </div>
        </div>
        <p class="page-subtitle">Select a part of the preview to edit it. Changes save automatically in this browser.</p>
      </div>
      <div class="card" ref="editorPanel">
        <!-- One of several panels: a segmented selector, not chips (a chip is
             a token) -->
        <div class="panel-tabs">
          <div ref="panelTabs" class="panel-scroll">
            <div v-thumb class="segmented" role="tablist" aria-label="Viewer settings">
              <button v-for="(label, key) in panels" :key="key" type="button" role="tab" :aria-selected="panel === key" @click="panel = key">{{ label }}</button>
            </div>
          </div>
        </div>
        <div :key="panel" class="stack">
          <p v-if="hidden" class="notice">This block is hidden. <button class="button button-s" @click="panel = 'blocks'">Edit blocks</button></p>
          <template v-if="panel === 'layout'">
            <h3>Desktop layout</h3>
            <div v-thumb class="segmented" role="radiogroup" aria-label="Information position">
              <button v-for="side in sides" :key="side" role="radio" :aria-checked="infoSide === side" @click="infoSide = side">{{ side }}</button>
            </div>
            <div v-if="infoSide !== 'below'" class="field">
              <span :id="`${id}-width`">Column width · {{ +infoColumnWidth.toFixed(1) }} rem</span>
              <RangeSlider
                v-model="infoColumnWidth"
                :min="infoWidth.min"
                :max="infoWidth.max"
                :labelledby="`${id}-width`"
                :value-text="`${+infoColumnWidth.toFixed(1)} rem`"
              />
            </div>
            <p class="page-subtitle">On screens up to 1024 px wide, information always appears below the image.</p>
            <h3>Controls</h3>
            <SettingLink section="controls" panel="mouse" setting="wheel" label="Mouse wheel" :value="wheelModes[wheelZoom]" />
          </template>
          <template v-if="panel === 'stage'">
            <h3>Image</h3>
            <label class="check"><input v-model="stageGlow" type="checkbox"> Ambient glow</label>
            <label class="check"><input v-model="zoomDial" type="checkbox"> Show zoom dial</label>
            <label class="check"><input v-model="originalFirst" type="checkbox"> Load original first</label>
            <p class="page-subtitle">Original files can use more data and take longer to load.</p>
            <h3>Controls</h3>
            <SettingLink section="controls" panel="mouse" setting="click" label="Click image" :value="controls.click" />
            <SettingLink section="controls" panel="mouse" setting="sensitivity" label="Wheel sensitivity" :value="controls.sensitivity + '%'" />
            <SettingLink section="controls" panel="touch" setting="double-tap" label="Double tap image" :value="controls.doubleTap" />
            <SettingLink section="controls" panel="touch" setting="swipe" label="Swipe between posts" :value="swipeNavigation ? 'On' : 'Off'" />
            <SettingLink section="controls" panel="touch" setting="pull" label="Pull down to close" :value="controls.pull ? 'On' : 'Off'" />
          </template>
          <template v-if="panel === 'blocks' || panel === 'actions'">
            <h3>Visible {{ panels[panel].toLowerCase() }} and order</h3>
            <ViewerOrder v-if="panel === 'blocks'" :items="infoBlocks" :labels="labels" @change="infoBlocks = $event" />
            <ViewerOrder v-else :items="actions" :labels="actionLabels" @change="actions = $event" />
            <p class="page-subtitle">Hiding Actions or Favorite disables favorite and album shortcuts. The floating heart stays on mobile.</p>
          </template>
          <template v-if="panel === 'information'">
            <h3>Facts and comments</h3>
            <div v-thumb class="segmented" role="radiogroup" aria-label="Facts and comments">
              <button role="radio" :aria-checked="factsMode === 'collapsed'" @click="factsMode = 'collapsed'">Collapsed</button>
              <button role="radio" :aria-checked="factsMode === 'always'" @click="factsMode = 'always'">Always open</button>
            </div>
            <h3>Artist commentary</h3>
            <label class="check"><input v-model="commentaryOriginal" type="checkbox"> Prefer original language</label>
            <label class="check"><input v-model="commentaryOpen" type="checkbox"> Expand long commentary</label>
          </template>
          <template v-if="panel === 'relations'">
            <h3>Related posts</h3>
            <div v-thumb class="segmented" role="radiogroup" aria-label="Related posts">
              <button role="radio" :aria-checked="relationsMode === 'graph'" @click="relationsMode = 'graph'">Graph</button>
              <button role="radio" :aria-checked="relationsMode === 'compact'" @click="relationsMode = 'compact'">Compact rows</button>
            </div>
          </template>
          <template v-if="panel === 'tags'">
            <h3>Tag groups</h3>
            <ViewerOrder :items="groups" :labels="tagLabels" @change="tagOrder = $event.map(item => item.id)" />
            <label class="check"><input v-model="tagSearchTools" type="checkbox"> Show add and exclude buttons</label>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.page-title-row { margin-bottom: 1rem; flex-wrap: wrap; }
.editor {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: var(--space-5);
  align-items: start;
}
.card { display: grid; gap: var(--space-4); }
/* Seven panels do not fit a narrow card: the selector scrolls sideways inside
   its track, and an edge that hides more fades inside the track (a
   scroll-driven mask; without overflow the timeline is inactive and nothing
   fades). The track stays whole; only the tabs fade. */
@property --fade-start { syntax: '<length>'; inherits: false; initial-value: 0px; }
@property --fade-end { syntax: '<length>'; inherits: false; initial-value: 0px; }
.panel-tabs {
  min-width: 0;
  margin-block-end: var(--space-4);
  padding: var(--space-1);
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
}
.panel-scroll {
  overflow-x: auto;
  scrollbar-width: none;
  border-radius: 999px;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 var(--fade-start), #000 calc(100% - var(--fade-end)), transparent);
  mask-image: linear-gradient(to right, transparent, #000 var(--fade-start), #000 calc(100% - var(--fade-end)), transparent);
  animation: panel-tabs-fade linear both;
  animation-timeline: scroll(self inline);
}
@keyframes panel-tabs-fade {
  from { --fade-start: 0px; --fade-end: 2rem; }
  8% { --fade-start: 2rem; }
  92% { --fade-end: 2rem; }
  to { --fade-start: 2rem; --fade-end: 0px; }
}
.panel-scroll::-webkit-scrollbar { display: none; }
.panel-scroll .segmented { width: max-content; min-width: 100%; box-sizing: border-box; padding: 0; background: none; box-shadow: none; }
.panel-scroll .segmented > button { flex: 1 0 auto; }
.chip { padding-inline: 0.75rem; min-height: var(--size-s); }
h3 { margin: 0; font-size: var(--type-heading); }
.segmented button { text-transform: capitalize; padding-inline: 0.4rem; }
.stack { gap: var(--space-3); }
h3:not(:first-child) { margin-top: 0.75rem; }
.preview {
  display: flex;
  gap: var(--space-3);
  padding: 0.65rem;
  border-radius: calc(var(--radius-s) + 0.65rem);
  background: var(--fill-track);
  margin-bottom: 0.8rem;
}
.left { flex-direction: row-reverse; }
.below { flex-direction: column; }
.preview button {
  position: relative;
  color: inherit;
  font-size: var(--type-control-s);
  font-weight: 700;
  border: none;
  border-radius: var(--radius-s);
  background: hsl(var(--surface));
  padding: 0.5rem 0.25rem;
  min-height: 2.75rem;
}
.preview button:hover, .preview button[aria-pressed=true] {
  box-shadow: inset 0 0 0 2px hsl(var(--primary-light));
}
.preview .stage {
  flex: 1;
  display: grid;
  place-items: center;
  background: #100e18;
  min-height: 13rem;
  overflow: hidden;
  isolation: isolate;
}
.stage img { width: 68%; max-width: 13rem; border-radius: var(--radius-s); }
.stage.glow::before {
  content: '';
  position: absolute;
  inset: 12%;
  background: center / cover url('@/assets/tanaka.webp');
  filter: blur(2rem);
  opacity: 0.55;
  z-index: -1;
}
.stage span, .stage small {
  position: absolute;
  background: #100e18aa;
  border-radius: 999px;
  padding: 0.15rem 0.5rem;
}
.stage span { top: 0.65rem; left: 0.65rem; }
.stage small { bottom: 0.65rem; right: 0.65rem; }
/* The preview is a miniature drawing of the post page, scaled down: its
   gaps are part of the drawing, not the spacing scale. */
.column {
  width: max(6.25rem, var(--column));
  display: grid;
  align-content: start;
  gap: 0.4rem;
}
.below .column { width: 100%; }
.below .stage img { max-width: 10rem; }
.column span { display: block; color: hsl(var(--text-muted)); margin-top: 0.35rem; }
.column .actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.2rem; }
.actions i, .facts, .line { display: block; background: var(--fill-tonal); border-radius: 999px; font-style: normal; }
.actions i { color: hsl(var(--primary-light)); }
.line { height: 0.2rem; margin: 0.2rem auto; width: 80%; background: currentColor; }
.facts { height: 0.55rem; width: 55%; margin: 0.4rem auto 0; }
.expanded { width: 85%; height: 1.8rem; }
.column .tags { display: flex; align-items: center; justify-content: center; gap: 0.2rem; }
.tags i { width: 12%; height: 0.4rem; background: currentColor; border-radius: 999px; }
@media (max-width: 800px) {
  .editor { grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
  .card { padding: 0.9rem; scroll-margin-bottom: 7rem; }
  .chip { font-size: var(--type-control-s); padding-inline: 0.6rem; }
  .below .stage { min-height: 8rem; }
  .below .stage img { max-width: 7rem; }
  .column button { padding-block: 0.3rem; }
}
</style>
