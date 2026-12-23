<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { maskPaths, type Point, type Preview } from '@/modules/nakata'
import { handles, type Reference } from '@/modules/nakataSurface'
import { corrected, emptyReview, issues, neutral, place, toggleIssue, type Placement, type Review } from '@/modules/nakataReview'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ sample: Preview; id: string; initial?: Review }>()
const auth = useAuthStore()
const frame = ref<HTMLElement>()
const labels = ['Left corner','Right corner','Bridge','Tip','Left eye','Right eye','Left cheek','Right cheek']
const saved = shallowRef(props.initial)
const draft = shallowRef(props.initial ?? emptyReview())
const history = shallowRef<Review[]>([])
const mode = ref<'Move' | 'Shape' | 'Landmarks'>('Move')
const clean = ref(false)
const selected = ref(3)
const landmark = ref(23)
const message = ref('')
const saving = ref(false)
const anatomy = computed(() => mode.value === 'Landmarks')
const diagnostic = computed(() => corrected(props.sample,draft.value.points))
const pivot = computed<Point>(() => {
  const [[x,y],[u,v]] = props.sample.eyes!
  return [(x+u)/2,(y+v)/2]
})
function autoAnchors(placement: Placement) {
  const paths = maskPaths(props.sample.eyes!,0,36,'Hybrid',props.sample,false,undefined,placement)
  return 'anchors' in paths ? paths.anchors : undefined
}
const target = computed(() => draft.value.anchors ?? autoAnchors(draft.value.placement))
function adjust(key: 'size' | 'rotation' | 'yaw', value: number) {
  const placement = {...draft.value.placement,[key]:value}
  const anchors = draft.value.anchors
  if (key === 'yaw' && anchors) {
    // Carry only the manual offsets into the newly projected surface.
    const before = autoAnchors(draft.value.placement)
    const after = autoAnchors(placement)
    if (before && after) {
      const shifted = {} as Reference
      for (const k of handles) {
        shifted[k] = [anchors[k][0]+after[k][0]-before[k][0],anchors[k][1]+after[k][1]-before[k][1]]
      }
      change({placement,anchors:shifted})
      return
    }
  }
  change({placement})
}
const pins = computed(() => anatomy.value ? diagnostic.value.points! :
  handles.map(k => place(target.value![k],pivot.value,draft.value.placement)))
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(saved.value ?? emptyReview()))
const controls = [
  { key:'size', label:'Size', min:50, max:160, unit:'%' },
  { key:'rotation', label:'Rotation', min:-90, max:90, unit:'°' },
  { key:'yaw', label:'Turn', min:-50, max:50, unit:'°' }
] as const
const pointNames = ['Left temple','Left jaw','Chin','Right jaw','Right temple',
  ...['Left brow','Right brow','Left lid','Right lid','Nose','Mouth'].flatMap((name,i) =>
    Array.from({length:[3,3,6,6,1,4][i]},(_,j) => i === 4 ? name : name+' '+(j+1)))]

function remember() {
  history.value = [...history.value.slice(-49),draft.value]
  message.value = ''
}
function change(update: Partial<Review>, record = true) {
  if (record) remember()
  draft.value = {...draft.value,...update}
  message.value = ''
}
function resetMask() {
  change({anchors:undefined,placement:neutral})
}
function move(i: number,x: number,y: number) {
  const clamp = (v: number) => Math.max(0,Math.min(1,v))
  const p = draft.value.placement
  if (mode.value === 'Move') {
    change({placement:{ ...p,x:clamp(x+pivot.value[0])-pivot.value[0],y:clamp(y+pivot.value[1])-pivot.value[1] }},false)
  } else if (anatomy.value) {
    const points = diagnostic.value.points!.slice()
    points[i] = [clamp(x),clamp(y)]
    change({points},false)
  } else if (target.value) {
    const point = place([clamp(x),clamp(y)],pivot.value,p,true)
    change({anchors:{...target.value,[handles[i]]:point}},false)
  }
}
function start(i: number): Point {
  if (mode.value !== 'Move') return pins.value[i]
  return [draft.value.placement.x,draft.value.placement.y]
}
let drag: { id: number; i: number; x: number; y: number; start: Point; moved: boolean } | undefined
function begin(event: PointerEvent,i: number) {
  if (!event.isPrimary || event.button !== 0) return
  if (anatomy.value) landmark.value = i
  else if (mode.value === 'Shape') selected.value = i
  drag = { id:event.pointerId,i,x:event.clientX,y:event.clientY,start:start(i),moved:false }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function pull(event: PointerEvent) {
  if (drag?.id !== event.pointerId || !frame.value) return
  const size = frame.value.getBoundingClientRect().width
  if (!drag.moved) remember()
  drag.moved = true
  move(drag.i,drag.start[0]+(event.clientX-drag.x)/size,drag.start[1]+(event.clientY-drag.y)/size)
}
function nudge(event: KeyboardEvent,i: number) {
  const delta: Record<string,Point> = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1] }
  const step = delta[event.key]
  if (!step) return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) remember()
  const [x,y] = start(i)
  move(i,x+step[0]/256,y+step[1]/256)
}
async function save() {
  const review = draft.value
  if (saving.value) return
  saving.value = true
  message.value = ''
  try {
    const response = await tanakaRequest<{version:number}>('/account/nakata/reviews','POST',
      { example:props.id,...review },auth.csrfToken)
    if (response.version !== 2) throw Error('Restart the dev server to save reviews.')
    saved.value = review
    if (review === draft.value) message.value = 'Review saved locally.'
  } catch (e) {
    message.value = (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <details v-if="target" class="reference">
    <summary>Review mask · {{ draft.issues.join(' + ') || 'Unrated' }}{{ dirty ? ' · unsaved' : saved ? ' · saved' : '' }}</summary>
    <div class="workspace">
      <div ref="frame" class="canvas" :class="{ editing: !clean }">
        <NakataView v-if="anatomy" :mode="clean ? 'Hybrid' : 'Image'" :result="diagnostic" />
        <NakataView v-else mode="Hybrid" :result="sample" :target="draft.anchors" :placement="draft.placement" />
        <button v-if="!clean && mode === 'Move'" class="pan" aria-label="Move mask"
          @pointerdown="begin($event,0)" @pointermove="pull" @lostpointercapture="drag = undefined" @keydown="nudge($event,0)" />
        <template v-else-if="!clean">
          <button v-for="([x,y],i) in pins" :key="i" class="pin" :class="{ active: (anatomy ? landmark : selected) === i, landmark: anatomy }"
            :aria-label="anatomy ? pointNames[i] : labels[i]" :style="{left:x*100+'%',top:y*100+'%'}"
            @pointerdown="begin($event,i)" @pointermove="pull" @lostpointercapture="drag = undefined"
            @keydown="nudge($event,i)" @focus="anatomy ? landmark = i : selected = i" />
        </template>
      </div>
      <div class="tools">
        <strong>Issues in the original Hybrid</strong>
        <div class="row options">
          <button v-for="issue in issues" :key="issue" class="button button-m" :aria-pressed="draft.issues.includes(issue)"
            @click="change({issues:toggleIssue(draft.issues,issue)})">{{ issue }}</button>
        </div>
        <PreferenceChoice v-model="mode" label="Edit" :labels="{Shape:'Contour'}" :options="['Move','Shape','Landmarks']" @update:model-value="clean = false" />
        <div class="row options">
          <span class="mini"><NakataView v-if="anatomy" mode="Hybrid" :result="diagnostic" />
            <NakataView v-else mode="Hybrid" :result="sample" :target="draft.anchors" :placement="draft.placement" /></span>
          <button class="button button-m" :aria-pressed="clean" @click="clean = !clean">{{ anatomy ? 'Refit preview' : 'Preview' }}</button>
        </div>
        <template v-if="mode === 'Move'">
          <div v-for="c in controls" :key="c.key">
            <span>{{ c.label }} · {{ draft.placement[c.key] }}{{ c.unit }}</span>
            <RangeSlider :label="c.label" :min="c.min" :max="c.max" :model-value="draft.placement[c.key]"
              @update:model-value="adjust(c.key,$event)" />
          </div>
          <button v-if="draft.anchors" class="button button-m" @click="change({anchors:undefined})">Clear shape edits</button>
        </template>
        <div v-else-if="mode === 'Shape' && !clean" class="row options">
          <button v-for="(label,i) in labels" :key="label" class="button button-s" :aria-pressed="selected === i"
            @click="selected = i" @keydown="nudge($event,i)">{{ label }}</button>
        </div>
        <template v-else-if="anatomy">
          <select v-model="landmark" aria-label="Landmark">
            <option v-for="(name,i) in pointNames" :key="i" :value="i">{{ name }}</option>
          </select>
          <span class="page-subtitle">Refit uses only the corrected landmarks. Mask edits stay separate.</span>
          <button class="button button-m" :disabled="!draft.points" @click="change({points:undefined})">Reset landmarks</button>
        </template>
        <div class="row options">
          <button class="button button-m" :disabled="!history.length" @click="draft = history.at(-1)!; history = history.slice(0,-1); message = ''">Undo</button>
          <button v-if="!anatomy" class="button button-m" @click="resetMask">Reset to Hybrid</button>
          <button v-if="saved" class="button button-m" @click="remember(); draft = saved">Restore saved</button>
        </div>
        <button class="button button-primary button-m" :disabled="saving || !dirty" @click="save">Save review</button>
        <span role="status" class="page-subtitle">{{ message || 'Saved locally with the example. The prediction and training labels stay unchanged.' }}</span>
      </div>
    </div>
  </details>
</template>
<style scoped>
summary { cursor: pointer; padding-block: var(--space-2); }
.workspace { display: grid; grid-template-columns: minmax(0, 3fr) minmax(14rem, 2fr); gap: var(--space-4); align-items: start; }
.canvas, .mini { display: block; position: relative; aspect-ratio: 1; }
.canvas { margin: var(--space-3); }
.mini { width: var(--size-m); overflow: hidden; border-radius: 50%; }
.editing :deep(svg) { opacity: .58; }
.tools { display: grid; gap: var(--space-2); }
.options { flex-wrap: wrap; gap: var(--space-1); }
.pin { position: absolute; translate: -50% -50%; width: var(--size-m); height: var(--size-m); touch-action: none; cursor: grab; background: none; border: 0; }
.pan { position: absolute; inset: 0; cursor: grab; touch-action: none; background: transparent; border: 0; }
.pin.landmark { width: 20px; height: 20px; }
.tools { min-width: 0; }
.canvas { position: sticky; top: var(--size-l); z-index: 1; }
@media (max-width: 700px) { .canvas { position: relative; top: auto; } }
.pin::after { content: ''; position: absolute; inset: 34%; border: 2px solid white; box-shadow: 0 0 0 1px black; border-radius: 50%; background: hsl(var(--aer)); }
.pin.active { z-index: 1; }
.pin.active::after { inset: 28%; background: hsl(var(--lux)); }
@media (max-width: 700px) { .workspace { grid-template-columns: minmax(0,1fr); } }
</style>
