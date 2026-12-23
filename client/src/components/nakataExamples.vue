<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import type { Preview } from '@/modules/nakata'
import { fitSurface, handles, type Reference } from '@/modules/nakataSurface'

const picker = ref<HTMLInputElement>()
type Example = Preview & { id: string; initial?: Reference }
const examples = shallowRef<Example[]>([])
const generation = ref(0)
const message = ref('')
const wire = ref(false)
const source = ref<'Image' | 'Points'>('Image')
const baseline = ref<'Pose' | 'Wrap' | 'Surface'>('Surface')

// Old examples have no owner. Keep them on the developer's device, even
// when the dev server is reachable from another machine on the LAN.
async function loadFolder() {
  const files = Array.from(picker.value?.files ?? [])
  if (!files.length) return
  const byPath = new Map(files.map(file => [file.webkitRelativePath,file]))
  const rows: Example[] = []
  let skipped = 0
  for (const path of [...byPath.keys()].sort()) {
    if (!path.endsWith('/fit.json')) continue
    const crop = byPath.get(path.replace(/fit\.json$/, 'crop.jpg'))
    try {
      if (!crop || crop.size > 360000 || byPath.get(path)!.size > 360000) throw Error()
      const data: Preview = JSON.parse(await byPath.get(path)!.text())
      const pair = (p: number[]) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
      if (data.reason || data.eyes?.length !== 2 || !data.eyes.every(pair) ||
          data.points?.length !== 28 || !data.points.every(pair) ||
          data.peaks?.length !== 28 || !data.peaks.every(Number.isFinite) || !fitSurface(data,0)) throw Error()
      const bytes = new Uint8Array(await crop.arrayBuffer())
      if (bytes[0] !== 255 || bytes[1] !== 216) throw Error()
      const image = 'data:image/jpeg;base64,' + btoa(Array.from(bytes,b => String.fromCharCode(b)).join(''))
      const dir = path.slice(0,-'fit.json'.length)
      const id = dir.split('/').at(-2)!
      const latest = [...byPath.keys()].filter(name => name.startsWith(dir+'reference-') &&
        /^reference-\d{8}-\d{6}\.\d{9}\.json$/.test(name.slice(dir.length))).sort().at(-1)
      let initial: Reference | undefined
      if (latest) {
        try {
          const ref = JSON.parse(await byPath.get(latest)!.text())
          if (ref.example === id && handles.every(key => pair(ref.anchors[key]))) initial = ref.anchors
        } catch { /* An incomplete reference must not hide the source crop. */ }
      }
      rows.push({ ...data, id, initial, image, faces: [], crop: undefined })
    } catch {
      skipped++
    }
  }
  generation.value++
  examples.value = rows
  message.value = skipped ? skipped + ' unavailable' : rows.length ? '' : 'No examples found.'
  if (picker.value) picker.value.value = ''
}
</script>

<template>
  <section class="examples">
    <div class="row options">
      <input ref="picker" hidden type="file" webkitdirectory multiple @change="loadFolder">
      <button class="button button-m" @click="picker?.click()">Open examples folder</button>
      <span class="page-subtitle" role="status">{{ message || (examples.length ? examples.length + ' examples' : 'experiments/nakata/out/examples · stays on this device') }}</span>
    </div>
    <div v-if="examples.length" class="row options">
      <PreferenceChoice v-model="source" label="Source" :options="['Image','Points']" />
      <PreferenceChoice v-model="baseline" label="Baseline" :options="['Pose','Wrap','Surface']" />
      <button class="button button-m" :aria-pressed="wire" @click="wire = !wire">Wireframe</button>
    </div>
    <div v-for="(sample,i) in examples" :key="generation + sample.id" class="comparison">
      <figure v-for="mode in ([source,baseline,'Hybrid'] as const)" :key="mode">
        <figcaption class="row">
          <strong>{{ mode === source ? '#' + (i+1) : mode }}</strong>
          <span v-if="mode !== source" class="mini"><NakataView :result="sample" :mode="mode" /></span>
        </figcaption>
        <div class="sample"><NakataView :result="sample" :mode="mode" :wire="wire && mode === 'Hybrid'" /></div>
      </figure>
      <NakataReference class="editor" :sample="sample" :id="sample.id" :initial="sample.initial" />
    </div>
  </section>
</template>

<style scoped>
.examples { display: grid; gap: var(--space-3); }
.options { flex-wrap: wrap; gap: var(--space-1); }
.comparison { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: var(--space-2); }
.editor { grid-column: 1 / -1; }
figure { margin: 0; }
figcaption { justify-content: space-between; height: var(--size-l); font-size: var(--type-control-s); }
.sample, .mini { display: block; position: relative; aspect-ratio: 1; overflow: hidden; border-radius: 50%; }
.mini { width: var(--size-m); }
@media (max-width: 400px) {
  .comparison { gap: var(--space-1); }
  figcaption { flex-direction: column; height: auto; min-height: calc(var(--size-m) + 1.6em); }
}
</style>
