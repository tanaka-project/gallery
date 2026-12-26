<route>
name: kitchensketches
meta:
  title: Gallery sketchbook
  requiresAuth: false
</route>

<script setup lang="ts">
import { ref } from 'vue'
import SketchStudy from '@/components/gallery/SketchStudy.vue'
import { studies, artistNotes, characterNotes } from '@/components/gallery/sketchbookSamples'
import MarginInk from '@/components/gallery/MarginInk.vue'
import { arrows, rareTags, tanakaTag, strokes, type sketches } from '@/components/gallery/marginSketches'

const seed = ref(0)
const reactions = [
  { title: 'Character search', items: characterNotes, rule: 'Explicit variations on posts featuring the character you searched for.' },
  { title: 'Artist search', items: artistNotes, rule: 'Unusual characters or series among at least 100 loaded posts by this artist on one board.' },
  ...studies.map(group => ({ ...group, rule: group.chance
    ? `About 1 in ${group.chance} eligible posts, before spacing checks.` +
      (group.title === 'NSFW' ? ' Bondage, rope, leash and blindfold appear half as often.' : '')
    : '' }))
]
const filter = ref('All')
const groups = [
  { title: 'Your favorites', rule: 'A single heart, a pair or a sparkling heart marks a post you favorited.', motifs: ['heart', 'hearts', 'love'] },
  { title: 'Time gaps', rule: 'In date order, the gap to the previous post exceeds both 24 hours and 12 times the median positive gap.', motifs: ['gap'] },
  { title: 'High scores', rule: 'Stars and crowns share one rank. With 12+ scored posts loaded, they mark the top 5% rounded up, excluding ties across the cutoff and scores below 1.', motifs: ['star', 'crown'] },
  { title: 'Rare tags', rule: 'Only unblurred posts qualify. Searched tags and tags on 10% or more of loaded posts are skipped. Rarer tags win. Combinations count separately and need at least one unsearched tag.', motifs: rareTags },
  { title: 'Tanaka’s corner', rule: `${tanakaTag} takes priority over other single tags. Look for her face or a signature, Tanaka (田中) or Nakata (中田).`, motifs: ['tanaka', 'signature'] },
  { title: 'Pen flourishes', rule: 'Just a doodle. About one in 97 posts without another sketch gets one.', motifs: ['swirl'] },
] as const satisfies readonly { title: string; rule: string; motifs: readonly (keyof typeof sketches)[] }[]
const examples = ['2026', 'Dec 2026', '22 Feb 2026', '31 Aug · 14:45', '★ 500+']
const sample = ref('22 Feb 2026')
</script>

<template>
  <article class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Gallery sketchbook</h1>
      <button class="button button-m" type="button" @click="seed++">Vary handwriting</button>
    </header>
    <h2 class="section-title">Gallery reactions</h2>
    <p>Compare the margin on the left with the enlarged drawing on the right.</p>
    <div class="samples">
      <button v-for="name in ['All', ...reactions.map(group => group.title)]" :key="name"
        type="button" class="button button-m" :aria-pressed="filter === name" @click="filter = name">{{ name }}</button>
    </div>
    <section v-for="group in reactions" v-show="filter === 'All' || filter === group.title" :key="group.title">
      <h3>{{ group.title }}</h3>
      <p v-if="group.rule">{{ group.rule }}</p>
      <ul class="sheet studies">
        <li v-for="(item, i) in group.items" :key="i">
          <div class="pair">
            <div class="gutter"><SketchStudy :item="item" :seed="seed + i" /></div>
            <SketchStudy class="detail" :item="item" :seed="seed + i" />
          </div>
          <div>{{ item.tag }}</div>
          <strong v-if="item.text || item.caption">{{ item.text === '中田田中!!' ? '中田 → 田中!!' : item.text || item.caption }}</strong>
        </li>
      </ul>
    </section>
    <h2 class="section-title">Saved positions</h2>
    <p>Each arrow points to a bookmark you placed in this search.</p>
    <ul class="sheet arrows">
      <li v-for="(_, i) in arrows" :key="i">
        <div class="pair">
          <div class="gutter"><MarginInk motif="bookmark" :seed="i" /></div>
          <MarginInk class="detail" motif="bookmark" :seed="i" />
        </div>
      </li>
    </ul>
    <h2 class="section-title">Margin sketches</h2>
    <p>When space runs out, earlier groups take priority. Each pair shows the same symbol drawn two ways.</p>
    <section v-for="group in groups" :key="group.title">
      <h3>{{ group.title }}</h3>
      <p>{{ group.rule }}</p>
      <ul class="sheet motifs">
        <li v-for="motif in group.motifs" :key="motif">
          <div class="variants">
            <div v-for="i in [0, 1]" :key="i" class="pair">
              <div class="gutter"><MarginInk :motif="motif" :seed="seed * 2 + i" /></div>
              <MarginInk class="detail" :motif="motif" :seed="seed * 2 + i" />
            </div>
          </div>
          {{ motif }}
        </li>
      </ul>
    </section>
    <h2 class="section-title">Chapter lettering</h2>
    <p>Dates mark time boundaries. In score order, the star beside a number marks a score threshold.</p>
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
section { margin-block: var(--space-4); }
p {
  margin-block: var(--space-1) var(--space-3);
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  max-width: 70ch;
}
h3 { margin-bottom: var(--space-2); }
.studies li { overflow-wrap: anywhere; }
.studies .detail { --margin: var(--space-6); }
.studies .pair { padding-block: var(--space-1); }
.sheet.motifs { grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); }
.variants, .variants .pair {
  display: flex;
  justify-content: center;
  gap: var(--space-3);
}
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
