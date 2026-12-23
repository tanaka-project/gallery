<route>
name: kitchennakata
meta:
  title: Nakata Vision
  requiresAuth: false
</route>

<script setup lang="ts">
import NakataExamples from '@/components/nakataExamples.vue'
import { fitSurface } from '@/modules/nakataSurface'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { inspection, maskPaths, faceWrap, headPose, perspective, type Eyes, type Point } from '@/modules/nakata'

const auth = useAuthStore()
const local = import.meta.env.DEV && import.meta.env.VITE_NAKATA === '1'
interface Status {
  version: string
  services: { vision?: { model: string; device: string; loaded: boolean; requests: number; last_ms?: number } }
}
const status = ref<Status>()
const connection = ref('')
const vision = computed(() => status.value?.services.vision)
const saving = ref(false)
const feedback = ref('')
const saved = ref(false)

async function refresh() {
  if (!local) return
  try {
    status.value = await tanakaRequest<Status>('/account/nakata/status')
    connection.value = ''
  } catch (e) {
    status.value = undefined
    connection.value = (e as Error).message
  }
}
onMounted(refresh)

async function annotate(reject: boolean) {
  const sample = inspection.value
  if (!sample?.image || saving.value || saved.value) return
  const eyes = reject ? null : adjusted.value ?? sample.eyes
  if (!reject && !eyes) return
  saving.value = true
  feedback.value = ''
  try {
    await tanakaRequest('/account/nakata/annotations', 'POST',
      { image: sample.image, model: sample.model, eyes }, auth.csrfToken)
    if (inspection.value === sample) {
      saved.value = true
      feedback.value = 'Saved locally.'
      void refresh()
    }
  } catch (e) {
    feedback.value = (e as Error).message
  } finally {
    saving.value = false
  }
}

const adjusted = ref<Eyes>()
const selected = ref(0)
const pose = computed(() => inspection.value && headPose(inspection.value))
const skew = computed(() => inspection.value ? perspective(inspection.value) : 0)
const guides = ref(false)
const wire = ref(false)
const surface = computed(() => inspection.value && fitSurface(inspection.value,pose.value?.pitch ?? 0))
const compare = ref<'Hybrid' | 'Surface' | 'Wrap' | 'Perspective' | 'Flat' | 'Phantom' | 'Tailored'>('Hybrid')
const panes = computed(() => ['Points', compare.value, 'Pose'] as const)
const exampleStatus = ref('')
const savingExample = ref(false)
async function saveExample() {
  const sample = inspection.value
  if (!sample?.image || savingExample.value) return
  const eyes = adjusted.value ?? (sample.reason ? undefined : sample.eyes)
  const paths = eyes ? Object.fromEntries(panes.value.filter(mode => mode !== 'Points').map(mode =>
    [mode, maskPaths(eyes, mode === 'Flat' ? 0 : skew.value, 36, mode, sample)])) : {}
  savingExample.value = true
  exampleStatus.value = ''
  try {
    const { id } = await tanakaRequest<{ id: string }>('/account/nakata/examples', 'POST',
      { ...sample, comparison: compare.value, adjusted: adjusted.value, paths }, auth.csrfToken)
    if (inspection.value === sample) exampleStatus.value = 'Saved locally · ' + id
  } catch (e) {
    if (inspection.value === sample) exampleStatus.value = (e as Error).message
  } finally {
    savingExample.value = false
  }
}
const anchors = computed(() => adjusted.value ?? inspection.value?.eyes)
const change = computed(() => {
  const original = inspection.value?.eyes
  if (!original || !adjusted.value) return ''
  return adjusted.value.map(([x,y],i) =>
    (36 * Math.hypot(x-original[i][0],y-original[i][1])).toFixed(2) + ' px').join(' / ')
})
function clear() {
  inspection.value = undefined
  adjusted.value = undefined
}
function move(index: number, x: number, y: number) {
  const points: Eyes = anchors.value ? [...anchors.value] : [[.32,.45],[.68,.45]]
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  points[index] = [clamp(x),clamp(y)]
  if (Math.hypot(points[1][0]-points[0][0], points[1][1]-points[0][1]) > .04) adjusted.value = points
}
function drag(event: PointerEvent) {
  if (!event.isPrimary) return
  const el = event.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width
  const y = (event.clientY - rect.top) / rect.height
  if (event.type === 'pointerdown') {
    el.setPointerCapture(event.pointerId)
    const distance = ([u,v]: Point) => Math.hypot(x-u,y-v)
    selected.value = anchors.value ? Number(distance(anchors.value[1]) < distance(anchors.value[0])) : Number(x > .5)
  }
  if (el.hasPointerCapture(event.pointerId)) move(selected.value,x,y)
}
function nudge(event: KeyboardEvent, i: number, [x,y]: Point) {
  const delta: Record<string, Point> = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }
  const step = delta[event.key]
  if (!step) return
  event.preventDefault()
  event.stopPropagation()
  move(i, x + step[0]/256, y + step[1]/256)
}
watch(() => auth.user?.id, clear)
onUnmounted(clear)
</script>

<template>
  <article class="page lab">
    <h1 class="page-title grad-type">Nakata Vision</h1>
    <div v-if="local" class="row options">
      <span v-if="vision" class="page-subtitle">Nakata {{ status?.version }} · {{ vision.device.toUpperCase() }} · {{ vision.loaded ? 'Loaded' : 'On demand' }} · {{ vision.requests }} requests<span v-if="vision.last_ms != null"> · Last {{ vision.last_ms }} ms</span></span>
      <span v-else>{{ connection || 'Checking Vision…' }}</span>
      <button class="button button-quiet button-s" @click="refresh">Refresh</button>
    </div>
    <p v-if="!local">Nakata Lab runs in local development.</p>
    <p v-else-if="!inspection">In the local avatar editor, choose Try mask, then Inspect in Kitchen.</p>
    <template v-else>
      <p class="page-subtitle">{{ inspection.model }} · {{ inspection.ms }} ms · {{ inspection.reason || 'Fitted' }}</p>
      <div class="row options">
        <button class="button button-m" :aria-pressed="guides" @click="guides = !guides">Overlay points</button>
        <button v-if="(compare === 'Surface' || compare === 'Hybrid') && surface" class="button button-m" :aria-pressed="wire" @click="wire = !wire">Wireframe</button>
        <button class="button button-m button-quiet" :disabled="!adjusted" @click="adjusted = undefined">Reset eyes</button>
        <button v-if="!anchors" class="button button-m" @click="adjusted = [[.32,.45],[.68,.45]]">Place eyes</button>
        <button class="button button-m button-quiet" @click="clear">Clear crop</button>
      </div>
      <div class="modes"><PreferenceChoice v-model="compare" label="Compare with Pose" :labels="{ Perspective: 'Depth' }" :options="['Flat', 'Perspective', 'Phantom', 'Tailored', 'Wrap', 'Surface', 'Hybrid']" /></div>
      <section class="panes">
        <figure v-for="mode in panes" :key="mode">
          <figcaption class="row">
            <strong>{{ mode === 'Perspective' ? 'Depth' : mode }}</strong>
            <span v-if="mode !== 'Points'" class="mini"><NakataView :result="inspection" :mode="mode" :adjusted="adjusted" /></span>
          </figcaption>
          <div class="frame" :class="{ round: mode !== 'Points' }">
            <NakataView :result="inspection" :mode="mode" :adjusted="adjusted" :guides="guides" :wire="wire && (mode === 'Surface' || mode === 'Hybrid')" />
            <div v-if="mode === 'Points'" class="editor" @pointerdown="drag" @pointermove="drag">
              <button v-for="([x,y], i) in anchors" :key="i" type="button" class="handle" :aria-label="i ? 'Right eye' : 'Left eye'"
                :style="{ left: x*100+'%', top: y*100+'%' }" @keydown="nudge($event, i, [x,y])" />
            </div>
          </div>
        </figure>
      </section>
      <p>Drag the eye rings or use arrow keys to compare both masks. Unsaved changes disappear when you leave.</p>
      <p v-if="change">Correction at 36 px · {{ change }}</p>
      <p class="page-subtitle">Coral centres · Mint eyelids · Amber points below 0.5 · Amber selected face · Dotted candidates · Dashed mint crop</p>
      <p v-if="pose" class="page-subtitle">Pose · yaw {{ pose.yaw.toFixed(3) }} · pitch {{ pose.pitch.toFixed(3) }}</p>
      <p v-if="compare === 'Wrap' && pose" class="page-subtitle">Wrap · bend {{ Math.round(faceWrap(inspection, pose.yaw)*100) }}%</p>
      <p v-else-if="(compare === 'Surface' || compare === 'Hybrid')" class="page-subtitle">{{ compare }} · {{ surface ? 'estimated yaw ' + Math.round(surface.yaw*180/Math.PI) + '°' : 'Pose fallback' }}</p>
      <p v-else-if="compare !== 'Flat'" class="page-subtitle">{{ compare }} · yaw {{ skew.toFixed(3) }}</p>
      <div class="row options">
        <button class="button button-m button-primary" :disabled="savingExample" @click="saveExample">Save example</button>
        <span class="page-subtitle" role="status">{{ exampleStatus || 'Keeps the clean crop, landmarks and mask comparison locally without labeling the eyes.' }}</span>
      </div>
      <section class="labels">
        <p class="page-subtitle">Eye labels go to Nakata’s local dataset. Your avatar stays unchanged.</p>
        <div class="row options">
          <button class="button button-m" :disabled="saving || saved || !anchors" @click="annotate(false)">{{ adjusted ? 'Save correction' : 'Accept eyes' }}</button>
          <button class="button button-m" :disabled="saving || saved" @click="annotate(true)">Save as unsuitable</button>
          <span role="status">{{ feedback }}</span>
        </div>
      </section>
      <details v-if="inspection.points">
        <summary>Landmark coordinates and heatmap peaks</summary>
        <table>
          <thead><tr><th>Point</th><th>X / 256</th><th>Y / 256</th><th>Peak</th></tr></thead>
          <tbody><tr v-for="([x,y], i) in inspection.points" :key="i"><td>{{ i }}</td><td>{{ (256*x).toFixed(1) }}</td><td>{{ (256*y).toFixed(1) }}</td><td>{{ inspection.peaks?.[i] }}</td></tr></tbody>
        </table>
      </details>
    </template>
    <NakataExamples v-if="local" :key="auth.user?.id" />
  </article>
</template>

<style scoped>
.modes { min-width: 0; overflow-x: auto; }
.lab { display: grid; gap: var(--space-3); }
.labels { display: grid; gap: var(--space-2); }
.options { flex-wrap: wrap; gap: var(--space-1); }
.panes { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,13rem),1fr)); gap: var(--space-4); }
figure { margin: 0; min-width: 0; }
figcaption { height: var(--size-l); justify-content: space-between; }
.frame, .mini { display: block; position: relative; aspect-ratio: 1; }
.round, .mini { border-radius: 50%; overflow: hidden; }
.mini { width: var(--size-m); }
.editor { position: absolute; inset: 0; touch-action: none; cursor: crosshair; }
.handle { position: absolute; width: var(--size-l); height: var(--size-l); translate: -50% -50%; border: none; background: none; cursor: grab; }
.handle::after { content: ''; position: absolute; inset: 25%; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 0 1px black; }
table { font-variant-numeric: tabular-nums; text-align: right; }
th,td { padding: var(--space-1) var(--space-2); }
</style>
