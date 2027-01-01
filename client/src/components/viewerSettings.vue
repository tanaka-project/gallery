<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  actions, commentaryOpen, commentaryOriginal, factsMode, infoBlocks,
  infoSide, originalFirst, relationsMode, resetPostViewer, stageGlow,
  swipeNavigation, tagOrder, tagSearchTools,
  wheelZoom, zoomDial
} from '@/modules/postViewer'
import { controls } from '@/modules/controls'
import { settingsLink, useSettingsPath } from '@/modules/settingsNavigation'
import { useRouter } from 'vue-router'
import { tagCategories } from '@/modules/tagCategories'
import ZoomDial, { dialLayout, readoutOf } from './zoomDial.vue'
import ViewerOrder from './viewerOrder.vue'
import sample from '@/assets/twilight.svg'
import { ambientGlow } from '@/modules/ambient'
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import FloatingCard from './floatingCard.vue'

const labels = {
  stage: 'Stage', actions: 'Actions', navigation: 'Navigation',
  information: 'Information', relations: 'Related', tags: 'Tags'
}
const actionLabels = { share: 'Share', album: 'Album', favorite: 'Favorite', 'copy-image': 'Copy image', 'copy-link': 'Copy link', 'find-similar': 'Find similar', avatar: 'Avatar' }
const tagLabels = Object.fromEntries(tagCategories.map(tag => [tag.key, tag.label]))
const groups = computed(() => tagOrder.value.map(id => ({ id })))
const sides = ['left', 'right', 'below'] as const
const wheelModes = { auto: 'Auto', on: 'Zoom', off: 'Scroll' }
const imageActions = { nothing: 'Nothing', zoom: 'Zoom', 'full size': 'Full size', favorite: 'Favorite' }
const qualities = ['Sample', 'Original'] as const
const preferredQuality = computed<typeof qualities[number]>({
  get: () => originalFirst.value ? 'Original' : 'Sample',
  set: value => { originalFirst.value = value === 'Original' }
})
const languages = ['Original', 'Translated'] as const
const preferredLanguage = computed<typeof languages[number]>({
  get: () => commentaryOriginal.value ? 'Original' : 'Translated',
  set: value => { commentaryOriginal.value = value === 'Original' }
})
const router = useRouter()
const path = useSettingsPath()

const ambient = ref('')
const liveGlow = ref<number>()
const intensity = computed(() => Math.max(0, Math.min(100, liveGlow.value ?? stageGlow.value)))
watch(() => intensity.value > 0, enabled => {
  if (enabled && !ambient.value) {
    ambientGlow(sample).then(value => { ambient.value = value }).catch(() => { /* Keep the dark stage. */ })
  }
}, { immediate: true })
const device = ref<'Mobile' | 'Desktop'>(useMediaQuery('(max-width: 800px)').value ? 'Mobile' : 'Desktop')
const mobile = computed(() => device.value === 'Mobile')
const dialScale = 1.5
const dialPosition = {
  '--dial-radius': dialLayout.radius + 'px',
  '--dial-hub': dialLayout.hub + 'px',
  '--dial-width': dialLayout.width + 'px'
}
const confirming = ref(false)
const card = ref<InstanceType<typeof FloatingCard>>()
const preview = ref<HTMLElement>()
type Panel = keyof typeof labels
const panel = computed(() => Object.hasOwn(labels, path.panel.value) ? path.panel.value as Panel : undefined)
const edit = (key?: Panel) => router.replace(settingsLink('viewer', key))
const selectedBlock = ref<HTMLElement>()
function revealBlock() {
  const block = selectedBlock.value
  const surface = card.value
  if (!block || !surface?.element?.open || surface.closing()) return
  if (surface.floating) return surface.place()

  // Leave the selected block above the sheet, including the last block.
  const rect = block.getBoundingClientRect()
  const space = innerHeight - surface.element.offsetHeight - 16
  const top = Math.max(12, Math.min(rect.top, space - rect.height))
  window.scrollBy({ top: rect.top - top, behavior: 'instant' })
}
watch([card, panel], ([surface, key]) => {
  if (!surface) return
  selectedBlock.value = preview.value?.querySelector<HTMLElement>('[data-block="' + key + '"]') ?? undefined
  if (!key) return surface.element?.close()
  const block = selectedBlock.value
  if (surface.floating) block?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  surface.show(block)
  revealBlock()
}, { flush: 'post' })
useResizeObserver(selectedBlock, revealBlock)
useResizeObserver(() => card.value?.element, revealBlock)
const close = () => card.value?.close()
function hideBlock() {
  infoBlocks.value = infoBlocks.value.map(item => item.id === panel.value ? { ...item, visible: false } : item)
  close()
}
</script>

<template>
  <section aria-label="Post viewer" :class="{ editing: panel }">
    <div class="page-title-row">
      <h2 class="section-title">Post viewer</h2>
      <div class="field field-m">
        Preview for
        <PreferenceChoice v-model="device" label="Preview for" :options="['Desktop', 'Mobile'] as const" />
      </div>
    </div>
    <div class="toolbar">
      <div v-if="!mobile" class="field field-m">
        Information panel position
        <PreferenceChoice v-model="infoSide" label="Information panel position" :options="sides"
          :labels="{ left: 'Left', right: 'Right', below: 'Below' }" />
      </div>
      <button v-if="!confirming" class="button button-m button-quiet button-danger" @click="confirming = true">Reset viewer</button>
      <div v-else class="row">
        <button class="button button-m" @click="confirming = false">Cancel</button>
        <button class="button button-m button-danger" @click="resetPostViewer(); confirming = false">Reset</button>
      </div>
    </div>
    <div ref="preview" class="preview" :class="[mobile ? 'below' : infoSide, { mobile }]">
      <button type="button" class="stage" data-block="stage" :class="{ selected: panel === 'stage' }" aria-label="Edit Stage" @click="edit('stage')">
        <i v-if="intensity" class="ambient" :style="{ background: ambient, opacity: intensity / 100 }" />
        <img :src="sample" alt="">
        <span class="stage-label">Stage</span>
        <span class="button button-s button-glass stage-edit" :class="{ 'button-primary': panel === 'stage' }" aria-hidden="true"><Icon name="ui-pencil" /> Edit</span>
        <span v-if="zoomDial" class="sample-dial" :style="dialPosition" aria-hidden="true">
          <span class="zoom-dial-shade" />
          <span class="zoom-dial-anchor"><ZoomDial :scale="dialScale" :max="8" /></span>
          <span class="glass zoom-dial-readout">{{ readoutOf(dialScale).text }}</span>
        </span>
      </button>
      <ViewerBlockList :labels="labels" :selected="panel" @edit="edit" />
    </div>
    <FloatingCard ref="card" class="viewer-card" aria-labelledby="block-title"
      @dismissed="panel && edit()" @keydown.stop>
      <div v-if="panel" class="body" data-order-scroll>
        <header class="row">
          <h2 id="block-title" class="section-title">{{ labels[panel] }}</h2>
          <button class="button button-m" autofocus @click="close">Done</button>
        </header>
        <div class="stack">
          <template v-if="panel === 'navigation'">
            <p class="page-subtitle">Step through the current list and any pools containing the post.</p>
          </template>
          <template v-if="panel === 'stage'">
            <div class="field field-m">
              Preferred quality
              <PreferenceChoice v-model="preferredQuality" label="Preferred quality" :options="qualities" />
              <span>Original files can use more data and take longer to load.</span>
            </div>
            <div class="field field-m">
              <div class="row">
                Ambient glow
                <span aria-hidden="true">{{ Math.round(intensity) }}%</span>
              </div>
              <RangeSlider v-model="stageGlow" label="Ambient glow" :max="100"
                :value-text="stageGlow + '%'" @live="liveGlow = $event" />
            </div>
            <div class="switch-row">
              <span class="field">Show zoom dial</span>
              <PreferenceChoice v-model="zoomDial" label="Show zoom dial" :options="[false, true]" />
            </div>
            <nav class="related-settings" aria-label="Controls">
              <h3>Controls</h3>
              <SettingLink section="controls" panel="mouse" setting="wheel" label="Mouse wheel" :value="wheelModes[wheelZoom]" />
              <SettingLink section="controls" panel="mouse" setting="click" label="Click image" :value="imageActions[controls.click]" />
              <SettingLink section="controls" panel="mouse" setting="sensitivity" label="Wheel sensitivity" :value="controls.sensitivity + '%'" />
              <SettingLink section="controls" panel="touch" setting="double-tap" label="Double tap image" :value="imageActions[controls.doubleTap]" />
              <SettingLink section="controls" panel="touch" setting="swipe" label="Swipe between posts" :value="swipeNavigation ? 'On' : 'Off'" />
              <SettingLink section="controls" panel="touch" setting="pull" label="Pull down to close" :value="controls.pull ? 'On' : 'Off'" />
            </nav>
          </template>
          <template v-if="panel === 'actions'">
            <ViewerOrder :items="actions" :labels="actionLabels" @change="actions = $event" />
            <p class="page-subtitle actions-note">Unchecked actions are available <span class="note-end">under <Icon name="ui-ellipsis" class="more-actions-icon" role="img" aria-label="More actions" /></span></p>
          </template>
          <template v-if="panel === 'information'">
            <div class="field field-m">
              Facts and comments
              <PreferenceChoice v-model="factsMode" label="Facts and comments"
                :options="['collapsed', 'always'] as const" :labels="{ collapsed: 'Collapsed', always: 'Always open' }" />
            </div>
            <div class="field field-m">
              Preferred language
              <PreferenceChoice v-model="preferredLanguage" label="Preferred language" :options="languages" />
            </div>
            <div class="switch-row">
              <span class="field">Expand long commentary</span>
              <PreferenceChoice v-model="commentaryOpen" label="Expand long commentary" :options="[false, true]" />
            </div>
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
            <div class="switch-row">
              <span class="field">Show add and exclude buttons</span>
              <PreferenceChoice v-model="tagSearchTools" label="Show add and exclude buttons" :options="[false, true]" />
            </div>
          </template>

          <button v-if="panel !== 'stage'" class="button button-quiet button-danger" @click="hideBlock">Hide {{ labels[panel] }}</button>
        </div>
      </div>
    </FloatingCard>
  </section>
</template>

<style scoped src="./zoomDialOverlay.css"></style>
<style scoped>
.page-title-row, .toolbar, header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
.page-title-row { margin-bottom: var(--space-4); }
.toolbar { align-items: end; margin-bottom: var(--space-3); }
.toolbar > :last-child { margin-left: auto; }
.preview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(42%, 16rem, 61%);
  gap: var(--space-3);
  padding: var(--space-3);
  background: hsl(var(--surface));
  /* Concentric with the stage and the sunken info rail inside it */
  border-radius: calc(var(--radius-s) + var(--space-2) + var(--space-3));
  container-type: inline-size;
  min-width: 0;
}
.left { grid-template-columns: clamp(42%, 16rem, 61%) minmax(0, 1fr); }
.left .stage { order: 1; }
.below { grid-template-columns: minmax(0, 1fr); }
.mobile { max-width: 25rem; margin-inline: auto; }
.stage {
  container-type: inline-size;
  display: grid;
  place-items: center;
  position: relative;
  min-height: 18rem;
  border-radius: calc(var(--radius-s) + var(--space-2));
  background: #100e18;
  border: none;
  color: inherit;
  overflow: hidden;
  isolation: isolate;
}
.stage:is(:hover, .selected) { outline: 2px solid hsl(var(--primary-light)); }
.stage:hover .stage-edit { --_layer: var(--layer-hover); }
.stage img { width: 90%; max-height: 32rem; object-fit: contain; }
.below .stage img { max-height: 20rem; }
.ambient {
  position: absolute;
  inset: 0;
  z-index: -1;
}
@container (max-width: 30rem) {
  .preview:not(.mobile, .below) .stage-label { display: none; }
  .preview:not(.mobile, .below) .stage { min-width: 0; padding: 0; }
}
.stage-label {
  position: absolute;
  top: var(--space-2);
  left: var(--space-2);
  display: flex;
  align-items: center;
  min-height: var(--size-s);
  background: #100e18aa;
  border-radius: 999px;
  padding: 0 var(--space-2);
  font-size: var(--type-meta);
  font-weight: 700;
}
.stage-edit {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  pointer-events: none;
}
.sample-dial {
  position: absolute;
  left: 50%;
  top: 50%;
  pointer-events: none;
  scale: min(1, 100cqi / var(--dial-width));
}
.sample-dial > span { left: 0; top: 0; }
.sample-dial > .zoom-dial-shade { top: calc(-1 * var(--dial-hub)); }
.preview:not(.below) .stage {
  position: sticky;
  top: calc(var(--header-bottom) + 1rem);
  align-self: start;
  height: min(65vh, 36rem);
}
.viewer-card { --card-width: 25rem; --card-dim: 12%; --sheet-height: 53dvh; }
@media (max-width: 1024px) {
  .editing { padding-bottom: 55dvh; }
  .preview:not(.below) .stage { position: relative; top: auto; height: 38dvh; }
}
.body {
  /* Text in the card's corner: the padding is at least its radius */
  padding: var(--radius-m);
  padding-bottom: max(var(--radius-m), env(safe-area-inset-bottom));
  overflow: auto;
  overscroll-behavior: contain;
}
header { margin-bottom: var(--space-4); }
h2, h3 { margin: 0; }
h3 { font-size: var(--type-heading); }
.stack { gap: var(--space-3); }
.actions-note { flex: none; }
.note-end { white-space: nowrap; }
.field .row { justify-content: space-between; font-variant-numeric: tabular-nums; }
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-inline-start: var(--inset-m);
}
.switch-row > .field { flex: 1; }
.related-settings { margin-top: var(--space-3); padding-inline: var(--inset-m); }
.related-settings h3 { margin-bottom: var(--space-1); font-size: var(--type-meta); font-weight: 600; color: hsl(var(--text-muted)); }
h3:not(:first-child) { margin-top: var(--space-3); }
</style>
