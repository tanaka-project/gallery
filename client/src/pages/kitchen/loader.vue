<route>
name: kitchenloader
meta:
  title: Loader failure
</route>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import Loader from '@/components/loader.vue'

// The failure module is loaded on first use, the way a real failure path would.
const row = ref<HTMLElement>()
const failed = ref(false)
let stops: (() => void)[] = []

const sizes = ['2.5rem', '5rem', '10rem'] as const
const swatches = ['--primary-dark', '--primary-light', '--accent', '--neutral-light']

async function fail() {
  reset()
  const svgs = [...(row.value?.querySelectorAll<SVGSVGElement>('svg.loader') ?? [])]
  if (!svgs.length) return
  const { playLoaderFailure } = await import('@/components/loaderFailure')
  stops = svgs.map((svg) => playLoaderFailure(svg))
  failed.value = true
}

function reset() {
  for (const stop of stops) stop()
  stops = []
  failed.value = false
}

onBeforeUnmount(reset)
</script>

<template>
  <main class="kitchen-loader">
    <h1>Loader failure</h1>
    <p class="note">
      Stem stays. Segments fall to the ground, tumble, and blink palette colours.
      Reduced motion plays nothing. Parameters live in <code>loaderFailure.ts</code>.
    </p>

    <div class="controls">
      <button type="button" :disabled="failed" @click="fail">Fail</button>
      <button type="button" :disabled="!failed" @click="reset">Reset</button>
    </div>

    <div
      ref="row"
      class="row"
    >
      <div
        v-for="size in sizes"
        :key="size"
        class="cell"
      >
        <div
          class="stage"
          :class="{ 'is-failed': failed }"
        >
          <Loader
            :size="size"
            color="var(--neutral-light)"
          />
          <!-- The failer's floor sits at y 147.4 of 150, so the line is 2.6 units up. -->
          <div
            class="ground"
            :style="{ bottom: `calc(${size} * 0.0173)`, left: `calc(${size} * -0.327)`, right: `calc(${size} * -0.51)` }"
          />
        </div>
        <span class="label">{{ size }}</span>
      </div>
    </div>

    <ul class="swatches">
      <li
        v-for="token in swatches"
        :key="token"
      >
        <span
          class="chip"
          :style="{ background: `hsl(var(${token}))` }"
        />
        <code>{{ token }}</code>
      </li>
    </ul>
  </main>
</template>

<style scoped>
.kitchen-loader {
  padding: var(--space-5) var(--space-4);
  color: var(--ink-tint);
}

.note {
  color: var(--text-muted);
  max-width: 40rem;
}

.controls {
  display: flex;
  gap: var(--space-2);
  margin-block: var(--space-4);
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
  align-items: flex-end;
}

.cell {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  /* room for the heap, which spills about a third of the size past the left
     edge and half of it past the right */
  padding-inline: 5rem;
}

.stage {
  position: relative;
  display: grid;
  place-items: end center;
  padding-bottom: 0;
}

/* The floor runs under the heap: from x -49 to 227 of a 150 box. Its height
   is set inline from the loader size. */
.ground {
  position: absolute;
  bottom: 0;
  height: 1px;
  background: var(--line);
  opacity: 0;
  transition: opacity var(--dur-glide) var(--ease-out-soft);
}

.is-failed .ground {
  opacity: 1;
}

.label {
  color: var(--text-muted);
  font-size: 0.85rem;
}

.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-5);
  list-style: none;
  padding: 0;
  margin-block-start: var(--space-6);
}

.swatches li {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.chip {
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-s);
  box-shadow: var(--glass-edge);
}
</style>
