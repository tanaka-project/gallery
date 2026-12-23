<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { maskPaths, type Point, type Preview } from '@/modules/nakata'
import { handles, type Reference } from '@/modules/nakataSurface'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ sample: Preview; id: string; initial?: Reference }>()
const auth = useAuthStore()
const frame = ref<HTMLElement>()
const labels = ['Left corner','Right corner','Bridge','Tip','Left eye','Right eye','Left cheek','Right cheek']
const original = computed(() => {
  const paths = maskPaths(props.sample.eyes!,0,36,'Hybrid',props.sample)
  return ('anchors' in paths && paths.anchors) || undefined
})
const saved = shallowRef(props.initial)
const draft = shallowRef(props.initial)
const target = computed(() => draft.value ?? original.value)
const selected = ref(3)
const key = computed(() => handles[selected.value])
const message = ref('')
const saving = ref(false)
const history = shallowRef<Reference[]>([])
const clean = ref(false)
let drag: { id: number; x: number; y: number; start: Point } | undefined

function remember() {
  if (target.value) history.value = [...history.value.slice(-49),target.value]
  message.value = ''
}
function move(x: number,y: number) {
  if (!target.value) return
  const clamp = (v: number) => Math.max(0,Math.min(1,v))
  draft.value = { ...target.value, [key.value]: [clamp(x),clamp(y)] }
}
function begin(event: PointerEvent,i: number) {
  if (!event.isPrimary || event.button !== 0 || !target.value) return
  selected.value = i
  drag = { id:event.pointerId, x:event.clientX, y:event.clientY, start:target.value[key.value] }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  remember()
}
function pull(event: PointerEvent) {
  if (drag?.id !== event.pointerId || !frame.value) return
  const size = frame.value.getBoundingClientRect().width
  move(drag.start[0]+(event.clientX-drag.x)/size,drag.start[1]+(event.clientY-drag.y)/size)
}
function nudge(event: KeyboardEvent,i: number) {
  const delta: Record<string,Point> = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1] }
  const step = delta[event.key]
  if (!step || !target.value) return
  event.preventDefault()
  event.stopPropagation()
  selected.value = i
  if (!event.repeat) remember()
  const [x,y] = target.value[key.value]
  move(x+step[0]/256,y+step[1]/256)
}
async function save() {
  const anchors = target.value
  if (!anchors || saving.value) return
  saving.value = true
  message.value = ''
  try {
    await tanakaRequest('/account/nakata/references','POST',{ example:props.id,anchors },auth.csrfToken)
    saved.value = anchors
    message.value = 'Reference saved locally.'
  } catch (e) {
    message.value = (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <details v-if="target" class="reference">
    <summary>Edit mask{{ saved ? ' · reference saved' : '' }}{{ draft && draft !== saved ? ' · unsaved' : '' }}</summary>
    <div class="workspace">
      <div ref="frame" class="canvas" :class="{ editing: !clean }">
        <NakataView mode="Hybrid" :result="sample" :target="target" />
        <template v-if="!clean">
          <button v-for="(name,i) in handles" :key="name" class="pin" :class="{ active: selected === i }"
            :aria-label="labels[i]" :style="{left:target[name][0]*100+'%',top:target[name][1]*100+'%'}"
            @pointerdown="begin($event,i)" @pointermove="pull" @lostpointercapture="drag = undefined"
            @keydown="nudge($event,i)" @focus="selected = i" />
        </template>
      </div>
      <div class="tools">
        <div class="row options">
          <span class="mini"><NakataView mode="Hybrid" :result="sample" :target="target" /></span>
          <button class="button button-m" :aria-pressed="clean" @click="clean = !clean">Preview</button>
        </div>
        <div v-if="!clean" class="row options">
          <button v-for="(label,i) in labels" :key="label" class="button button-s" :aria-pressed="selected === i"
            @click="selected = i" @keydown="nudge($event,i)">{{ label }}</button>
        </div>
        <div class="row options">
          <button class="button button-m" :disabled="!history.length" @click="draft = history.at(-1); history = history.slice(0,-1); message = ''">Undo</button>
          <button class="button button-m" @click="remember(); draft = original">Reset to Hybrid</button>
          <button v-if="saved" class="button button-m" @click="remember(); draft = saved">Restore saved</button>
        </div>
        <button class="button button-primary button-m" :disabled="saving || target === saved" @click="save">Save reference</button>
        <span role="status" class="page-subtitle">{{ message || 'Saves eight mask points beside the original example. Eye labels stay unchanged.' }}</span>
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
.pin::after { content: ''; position: absolute; inset: 34%; border: 2px solid white; box-shadow: 0 0 0 1px black; border-radius: 50%; background: hsl(var(--aer)); }
.pin.active { z-index: 1; }
.pin.active::after { inset: 28%; background: hsl(var(--lux)); }
@media (max-width: 700px) { .workspace { grid-template-columns: minmax(0,1fr); } }
</style>
