<route>
name: kitchenrelations
meta:
  title: Relations
  requiresAuth: false
</route>

<script setup lang="ts">
// The relations diagram with made-up families, at the info column's width and
// at a phone's.
import { ref } from 'vue'
import PostRelations from '@/components/postRelations.vue'
import type { Post, PostRelations as Relations } from '@/modules/safebooru'

function picture(id: number) {
  const hue = (id * 47) % 360
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue} 60% 66%)'/><stop offset='1' stop-color='hsl(${hue + 40} 55% 38%)'/></linearGradient></defs><rect width='100' height='100' fill='url(#g)'/><text x='50' y='58' font-size='22' text-anchor='middle' fill='white' font-family='sans-serif'>${id}</text></svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

function fake(id: number, extra: Partial<Post> = {}): Post {
  const url = picture(id)
  return {
    id, md5: '', rating: 'safe', state: 'active',
    votes: { up: 0, down: 0, score: 0 },
    files: { preview: url, sample: url, full: url },
    dimensions: { width: 100, height: 100 },
    tagCount: { all: 0 }, tags: { all: [] },
    ...extra
  }
}
const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => fake(from + index))
const family = (parent: Post | undefined, siblings: Post[], children: Post[]): Relations => ({ parent, siblings, children, complete: true })

const cases: { title: string; post: Post; preset?: Relations }[] = [
  { title: 'Parent with children', post: fake(100, { hasChildren: true }), preset: family(undefined, [], range(101, 3)) },
  { title: 'Child with siblings and parent', post: fake(201, { parent: 200 }), preset: family(fake(200), range(202, 3), []) },
  { title: 'Child with siblings, parent and its own children', post: fake(301, { parent: 300, hasChildren: true }), preset: family(fake(300), range(302, 2), range(310, 3)) },
  { title: 'Only a parent (one line)', post: fake(401, { parent: 400 }), preset: family(fake(400), [], []) },
  { title: 'Only one child (one line)', post: fake(500, { hasChildren: true }), preset: family(undefined, [], range(501, 1)) },
  { title: 'Large family (scrolls)', post: fake(600, { parent: 599, hasChildren: true }), preset: family(fake(599), range(601, 15), range(620, 21)) },
  {
    title: 'States: parent gone, deleted, removed, hidden, blurred rating',
    post: fake(700, { parent: 699 }),
    preset: family(undefined, [
      fake(701, { state: 'deleted' }),
      fake(702, { state: 'banned', files: {} }),
      fake(703, { state: 'hidden', files: {} }),
      fake(704, { rating: 'explicit' })
    ], [])
  },
  {
    title: 'Blurred ratings under connectors',
    post: fake(750, { parent: 749, hasChildren: true, rating: 'explicit' }),
    preset: family(fake(749, { rating: 'questionable' }), [fake(751, { rating: 'explicit' })], [fake(752, { rating: 'explicit' }), fake(753, { rating: 'questionable' })])
  },
  { title: 'Loading (one line, then it may grow)', post: fake(800, { parent: 799 }) },
  { title: 'Parent gone, the only relative', post: fake(900, { parent: 899 }), preset: family(undefined, [], []) }
]
const widths = ['24rem', '21rem']
const mode = ref<'graph' | 'compact'>(new URLSearchParams(location.search).get('mode') === 'compact' ? 'compact' : 'graph')
</script>

<template>
  <main class="matrix">
    <h1>Relations</h1>
    <p><button type="button" class="button button-m" @click="mode = mode === 'graph' ? 'compact' : 'graph'">{{ mode === 'graph' ? 'Show compact' : 'Show graph' }}</button></p>
    <section v-for="item in cases" :key="item.title">
      <h2>{{ item.title }}</h2>
      <div class="matrix-row">
        <div v-for="width in widths" :key="width" class="matrix-col" :style="{ width }">
          <PostRelations :post="item.post" board-key="matrix" :preset="item.preset" :mode="mode" />
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.matrix { padding: 1.5rem; display: grid; gap: 2rem; }
.matrix-row { display: flex; gap: 2rem; flex-wrap: wrap; align-items: flex-start; }
.matrix-col { padding: 0.5rem 1rem 1rem; border: 1px solid hsl(var(--neutral-light) / 12%); border-radius: 0.8rem; }
h2 { font-size: 0.9rem; margin: 0 0 0.6rem; }
</style>
