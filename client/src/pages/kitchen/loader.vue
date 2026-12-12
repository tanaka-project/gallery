<route>
name: kitchenloader
meta:
  title: Loader failure
</route>

<script setup lang="ts">
import { ref } from 'vue'
import Loader from '@/components/loader.vue'

// One loader per size, all toggled together. The tint is a palette token, so
// the shock colour is checked against more than one loader colour.
const failed = ref(false)
const sizes = ['2.5rem', '5rem', '10rem'] as const
const tints = ['--neutral-light', '--primary-light', '--primary-dark', '--compl'] as const
const tint = ref<(typeof tints)[number]>('--neutral-light')
const swatches = ['--primary-dark', '--primary-light', '--accent', '--neutral-light', '--compl']
</script>

<template>
  <main class="kitchen-loader">
    <h1>Loader failure</h1>
    <p class="note">
      Stem stays. Segments fall to the ground, tumble, and blink palette colours.
      The failed state is the <code>failed</code> prop on Loader. Reduced motion holds the settled pose.
    </p>

    <div class="controls">
      <button
        type="button"
        :disabled="failed"
        @click="failed = true"
      >
        Fail
      </button>
      <button
        type="button"
        :disabled="!failed"
        @click="failed = false"
      >
        Reset
      </button>
      <div
        class="tints"
        role="group"
        aria-label="Loader colour"
      >
        <button
          v-for="token in tints"
          :key="token"
          type="button"
          class="tint"
          :aria-pressed="tint === token"
          :data-tip="token"
          @click="tint = token"
        >
          <span
            class="chip"
            :style="{ background: `hsl(var(${token}))` }"
          />
        </button>
      </div>
    </div>

    <div class="row">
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
            :color="`hsl(var(${tint}))`"
            :failed="failed"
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
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-block: var(--space-4);
}

.tints {
  display: flex;
  gap: var(--space-2);
  margin-inline-start: var(--space-3);
}

.tint {
  padding: 0.25rem;
  border-radius: var(--radius-s);
}

.tint[aria-pressed='true'] {
  outline: 2px solid var(--ink-tint);
  outline-offset: 2px;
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
  display: inline-block;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-s);
  box-shadow: var(--glass-edge);
}
</style>
