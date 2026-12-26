<route>
name: kitchensketches
meta:
  title: Gallery sketchbook
  requiresAuth: false
</route>

<script setup lang="ts">
import { ref } from 'vue'
import MarginInk from '@/kitchen/MarginInk.vue'
import { arrows, sketches, strokes } from '@/kitchen/marginSketches'

const seed = ref(0)
const motifs = Object.keys(sketches) as (keyof typeof sketches)[]
const examples = ['2026', 'Dec 2026', '22 Feb 2026', '31 Aug · 14:45', '★ 500+']
const sample = ref('22 Feb 2026')
</script>

<template>
  <article class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Gallery sketchbook</h1>
      <button class="button button-m" type="button" @click="seed++">New variation</button>
    </header>
    <h2 class="section-title">Bookmark arrows</h2>
    <ul class="sheet arrows">
      <li v-for="(_, i) in arrows" :key="i">
        <div class="pair">
          <div class="gutter"><MarginInk motif="bookmark" :seed="i" /></div>
          <MarginInk class="detail" motif="bookmark" :seed="i" />
        </div>
      </li>
    </ul>
    <h2 class="section-title">Margin sketches</h2>
    <ul class="sheet">
      <li v-for="(motif, i) in motifs" :key="motif">
        <div class="pair">
          <div class="gutter"><MarginInk :key="seed" :motif="motif" :seed="seed + i" /></div>
          <MarginInk class="detail" :key="seed" :motif="motif" :seed="seed + i" />
        </div>
        {{ motif.replaceAll('_', ' ') }}
      </li>
    </ul>
    <h2 class="section-title">Chapter lettering</h2>
    <div class="samples">
      <button v-for="text in examples" :key="text" type="button" class="button button-m"
        :aria-pressed="sample === text" @click="sample = text">{{ text }}</button>
    </div>
    <ul class="sheet dates">
      <li v-for="(_, i) in strokes" :key="i">
        <div class="pair">
          <div class="gutter"><MarginInk :label="sample" :seed="seed + i" /></div>
          <MarginInk class="detail" :label="sample" :seed="seed + i" />
        </div>
      </li>
    </ul>
  </article>
</template>

<style scoped>
.page-header, .samples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.samples { justify-content: start; margin-bottom: var(--space-3); }
.section-title { margin-block: var(--space-5) var(--space-3); }
.sheet {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  padding: var(--space-3);
  text-align: center;
  background: hsl(var(--surface));
  border-radius: var(--radius-m);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
.pair {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  min-height: 7rem;
  margin-bottom: var(--space-2);
}
.gutter {
  width: var(--space-5);
  align-self: stretch;
  display: grid;
  place-items: center;
  background: hsl(var(--compl-background));
}
@media (max-width: 1024px) {
  .gutter { width: var(--space-4); }
}
.detail { --margin: 3rem; }
.arrows .pair { min-height: 4rem; margin: 0; }
.arrows .detail { --margin: 4rem; }
.dates .detail { --margin: 2rem; }
.dates .pair { margin: 0; min-height: 14rem; }
</style>
