<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  actions, commentaryOpen, commentaryOriginal, factsMode, infoBlocks,
  infoSide, originalFirst, relationsMode, resetPostViewer, stageGlow,
  swipeNavigation, tagOrder, tagSearchTools, visibleActions,
  wheelZoom, zoomDial
} from '@/modules/postViewer'
import { controls } from '@/modules/controls'
import { settingsLink, useSettingsPath } from '@/modules/settingsNavigation'
import { useRouter } from 'vue-router'
import { tagCategories } from '@/modules/tagCategories'
import ViewerOrder from './viewerOrder.vue'
import sample from '@/assets/tanaka.webp'
import { ambientGlow } from '@/modules/ambient'
import { useMediaQuery } from '@vueuse/core'
import { springEnter, springLeave, stopMotion } from '@/modules/motion'
import { suspended } from '@/modules/shortcuts'
import share from '@/assets/gallery/share.svg'
import album from '@/assets/gallery/album.svg'
import favorite from '@/assets/favorite-heart.svg'
import copyImage from '@/assets/gallery/copy-image.svg'
import copyLink from '@/assets/gallery/copy-link.svg'
import arrow from '@/assets/gallery/chevron.svg'

const icons = { share, album, favorite, 'copy-image': copyImage, 'copy-link': copyLink }
const labels = {
  stage: 'Stage', actions: 'Actions', navigation: 'Navigation',
  information: 'Information', relations: 'Related', tags: 'Tags'
}
const actionLabels = { share: 'Share', album: 'Album', favorite: 'Favorite', 'copy-image': 'Copy image', 'copy-link': 'Copy link' }
const tagLabels = Object.fromEntries(tagCategories.map(tag => [tag.key, tag.label]))
const groups = computed(() => tagOrder.value.map(id => ({ id })))
const sides = ['left', 'right', 'below'] as const
const wheelModes = { auto: 'Auto', on: 'Zoom', off: 'Scroll' }
const router = useRouter()
const path = useSettingsPath()

const ambient = ref('')
watch(stageGlow, enabled => {
  if (enabled && !ambient.value) {
    ambientGlow(sample).then(value => { ambient.value = value }).catch(() => { /* Keep the dark stage. */ })
  }
}, { immediate: true })
const mobile = ref(useMediaQuery('(max-width: 800px)').value)
const confirming = ref(false)
const dialog = ref<HTMLDialogElement>()
type Panel = keyof typeof labels
const panel = computed(() => Object.hasOwn(labels, path.panel.value) ? path.panel.value as Panel : undefined)
const edit = (key?: Panel) => router.replace(settingsLink('viewer', key))
let opened = false
function release() {
  if (opened) suspended.value--
  opened = false
}
watch([dialog, panel], ([el, key]) => {
  if (!el) return
  if (key && !opened) {
    opened = true
    suspended.value++
    el.showModal()
    springEnter(el, () => {})
  } else if (!key && opened) {
    stopMotion(el)
    el.close()
    release()
  }
}, { flush: 'post' })
onBeforeUnmount(() => {
  if (dialog.value) stopMotion(dialog.value)
  release()
})
function close() {
  if (dialog.value) springLeave(dialog.value, () => { void edit() })
}
function hideBlock() {
  infoBlocks.value = infoBlocks.value.map(item => item.id === panel.value ? { ...item, visible: false } : item)
  close()
}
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

    <div class="toolbar">
      <div v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Preview device">
        <button v-for="name in ['Desktop', 'Mobile']" :key="name" role="radio" :aria-checked="mobile === (name === 'Mobile')" @click="mobile = name === 'Mobile'">{{ name }}</button>
      </div>
      <div v-if="!mobile" v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Information position">
        <button v-for="side in sides" :key="side" role="radio" :aria-checked="infoSide === side" @click="infoSide = side">{{ side }}</button>
      </div>
    </div>
    <p class="page-subtitle">Select a block to edit it. Drag the handles to reorder blocks on both devices.</p>
    <div class="preview" :class="[mobile ? 'below' : infoSide, { mobile }]">
      <button class="stage" aria-label="Edit Stage" @click="edit('stage')">
        <i v-if="stageGlow" class="ambient" :style="{ background: ambient }" />
        <img :src="sample" alt="">
        <span>Stage <Icon name="page-preferences" size="1rem" /></span>
        <small v-if="zoomDial">100%</small>
      </button>
      <ViewerBlockList :labels="labels" @edit="edit">
        <template #default="{ id }">
          <span v-if="id === 'actions'" class="tiles">
            <span v-for="action in visibleActions" :key="action" class="tile">
              <img :src="icons[action]" alt="">{{ actionLabels[action] }}
            </span>
            <span v-if="!visibleActions.length">No actions shown</span>
          </span>
          <span v-else-if="id === 'navigation'" class="steps">
            <img :src="arrow" alt=""><i class="line" /> 3 / 8 <img :src="arrow" alt="">
          </span>
          <span v-else-if="id === 'information'" class="copy">
            <i class="line heading" />
            <i v-for="n in commentaryOpen ? 5 : 2" :key="n" class="line" />
            <i class="facts" :class="{ expanded: factsMode === 'always' }" />
          </span>
          <span v-else-if="id === 'relations'" class="related" :class="relationsMode">
            <i v-for="n in 4" :key="n" />
          </span>
          <span v-else class="tags">
            <span v-for="(key, n) in tagOrder" :key="key" :class="'tag-' + key">
              <i :style="{ width: (2.5 + n * 1.7 % 3) + 'rem' }" /><b v-if="tagSearchTools">±</b>
            </span>
          </span>
        </template>
      </ViewerBlockList>
    </div>
    <dialog ref="dialog" class="popover" aria-labelledby="block-title" @cancel.prevent="close"
      @click.self="close" @keydown.stop>
      <div v-if="panel" class="body">
        <header class="row">
          <h2 id="block-title" class="section-title">{{ labels[panel] }}</h2>
          <button class="button button-m" autofocus @click="close">Done</button>
        </header>
        <div class="stack">
          <template v-if="panel === 'navigation'">
            <p class="page-subtitle">Step through the current list and any pools containing the post.</p>
          </template>
          <template v-if="panel === 'stage'">
            <h3>Image</h3>
            <label class="check"><input v-model="stageGlow" type="checkbox"> Ambient glow</label>
            <label class="check"><input v-model="zoomDial" type="checkbox"> Show zoom dial</label>
            <label class="check"><input v-model="originalFirst" type="checkbox"> Load original first</label>
            <p class="page-subtitle">Original files can use more data and take longer to load.</p>
            <h3>Controls</h3>
            <SettingLink section="controls" panel="mouse" setting="wheel" label="Mouse wheel" :value="wheelModes[wheelZoom]" />
            <SettingLink section="controls" panel="mouse" setting="click" label="Click image" :value="controls.click" />
            <SettingLink section="controls" panel="mouse" setting="sensitivity" label="Wheel sensitivity" :value="controls.sensitivity + '%'" />
            <SettingLink section="controls" panel="touch" setting="double-tap" label="Double tap image" :value="controls.doubleTap" />
            <SettingLink section="controls" panel="touch" setting="swipe" label="Swipe between posts" :value="swipeNavigation ? 'On' : 'Off'" />
            <SettingLink section="controls" panel="touch" setting="pull" label="Pull down to close" :value="controls.pull ? 'On' : 'Off'" />
          </template>
          <template v-if="panel === 'actions'">
            <h3>Visible actions and order</h3>
            <ViewerOrder :items="actions" :labels="actionLabels" @change="actions = $event" />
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

          <button v-if="panel !== 'stage'" class="button button-quiet button-danger" @click="hideBlock">Hide {{ labels[panel] }}</button>
        </div>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.page-title-row, .toolbar, header { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.page-title-row { margin-bottom: 1rem; }
.segmented button { text-transform: capitalize; }
.page-subtitle { margin: 0.8rem 0; }
.preview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(42%, 16rem, 61%);
  gap: 0.7rem;
  padding: 0.7rem;
  background: hsl(var(--surface-sunken) / 70%);
  border-radius: calc(var(--radius-s) + 0.7rem);
  container-type: inline-size;
  min-width: 0;
}
.left { grid-template-columns: clamp(42%, 16rem, 61%) minmax(0, 1fr); }
.left .stage { order: 1; }
.below { grid-template-columns: minmax(0, 1fr); }
.mobile { max-width: 25rem; margin-inline: auto; }
.stage {
  display: grid;
  place-items: center;
  position: relative;
  min-height: 18rem;
  border-radius: var(--radius-s);
  background: #100e18;
  border: none;
  color: inherit;
  overflow: hidden;
  isolation: isolate;
}
.stage:hover { outline: 2px solid hsl(var(--primary-light)); }
.stage img { width: 90%; max-height: 32rem; object-fit: contain; }
.below .stage img { max-height: 20rem; }
.ambient {
  position: absolute;
  inset: 0;
  opacity: 0.55;
  z-index: -1;
}
@container (max-width: 30rem) {
  .preview:not(.mobile, .below) .stage span { font-size: 0; gap: 0; }
  .preview:not(.mobile, .below) .stage { min-width: 0; padding: 0; }
}
.stage span, .stage small {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: #100e18aa;
  border-radius: 2rem;
  padding: 0.35rem 0.65rem;
  font-size: 0.8rem;
  font-weight: 700;
}
.stage span { top: 0.65rem; left: 0.65rem; }
.stage small { bottom: 0.65rem; right: 0.65rem; }
.tiles, .steps, .related, .tags { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.tile, .steps img, .related i, .facts, .line {
  background: var(--fill-tonal);
  border-radius: 0.55rem;
}
.tile { display: grid; justify-items: center; gap: 0.3rem; padding: 0.55rem 0.2rem; flex: 1 1 4rem; font-size: 0.72rem; font-weight: 700; }
.tile img { height: 1.25rem; width: 1.25rem; }
.steps { font-size: 0.8rem; font-weight: 700; }
.steps img { width: 2rem; height: 2rem; padding: 0.55rem; border-radius: 50%; }
.steps img:last-child { transform: rotate(180deg); }
.copy { display: grid; gap: 0.45rem; }
.line { height: 0.4rem; flex: 1; }
.line.heading { height: 0.75rem; width: 60%; margin-bottom: 0.25rem; }
.line:nth-last-child(2) { width: 72%; }
.facts { height: 1.25rem; width: 40%; margin-top: 0.25rem; }
.expanded { width: 100%; height: 3rem; }
.related i { width: 2.5rem; aspect-ratio: 1; }
.graph i:first-child { margin-right: 1.2rem; position: relative; }
.graph i:first-child::after { content: ''; position: absolute; top: 50%; left: 100%; width: 1.6rem; height: 2px; background: var(--fill-tonal); }
.tags span { display: flex; align-items: center; gap: 0.2rem; font-size: 0.8rem; }
.tags i { background: currentColor; height: 0.48rem; opacity: 0.72; border-radius: 1rem; }
dialog { width: min(28rem, calc(100vw - 2rem)); max-height: 85dvh; padding: 0; border: 0; color: inherit; }
dialog::backdrop { background: hsl(var(--surface-sunken) / 48%); }
.body { padding: 1.25rem; }
header { margin-bottom: 1rem; }
h2, h3 { margin: 0; }
h3 { font-size: 1rem; }
.stack { gap: 0.65rem; }
h3:not(:first-child) { margin-top: 0.75rem; }
</style>
