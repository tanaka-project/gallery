<script setup lang="ts">
import { computed, ref } from 'vue'
import { publicPreview } from '@/modules/albums'
import { blurred, mediaReferrer } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'

const props = defineProps<{ posts: Post[]; series: boolean }>()
const failed = ref(new Set<string>())
const images = computed(() => props.posts.flatMap(post => {
  const medium = publicPreview(post, 'medium')
  const url = medium && failed.value.has(medium) ? post.files.preview : medium
  return url && !failed.value.has(url) ? [{ url, blur: blurred(post) }] : []
}).slice(0, 3))
</script>

<template>
  <div class="pool-cover" :class="{ series }" aria-hidden="true">
    <span v-for="image in images" :key="image.url" class="print">
      <img :src="image.url" alt="" loading="lazy" :referrerpolicy="mediaReferrer(image.url)"
        :class="{ blurred: image.blur }" @error="failed.add(image.url)">
    </span>
    <span v-if="!images.length" class="print"><Icon name="page-pools" thickness="1.5" /></span>
  </div>
</template>

<style scoped>
.pool-cover {
  position: relative;
  isolation: isolate;
  aspect-ratio: 1;
  width: 100%;
}
.print {
  position: absolute;
  display: grid;
  place-items: center;
  inset: 14%;
  overflow: hidden;
  color: hsl(var(--text-muted));
  border: 3px solid hsl(var(--surface-raised));
  border-radius: var(--radius-s);
  background: hsl(var(--surface));
  box-shadow: 0 0.4rem 1.1rem hsl(var(--surface-sunken) / 70%);
  transition: transform var(--dur-glide) var(--ease-out-soft);
  transform: rotate(6deg) translate(5%, -4%);
  z-index: 3;
}
.print:nth-child(2) { z-index: 2; transform: rotate(-10deg) translate(-9%, 4%); }
.print:nth-child(3) { z-index: 1; transform: rotate(-2deg) translate(0, 11%); }
.print img { position: absolute; width: 100%; height: 100%; object-fit: cover; }
.blurred { filter: blur(10px) saturate(.8); transform: scale(1.3); }
.series .print { inset: 10% 22%; transform: translate(-10%, 4%); }
.series .print:nth-child(2) { transform: translate(1%, 0); }
.series .print:nth-child(3) { transform: translate(12%, -4%); }
.series .print:only-child { transform: none; }
@media (hover: hover) {
  :is(a:hover, a:focus-visible) .pool-cover:not(.series) .print:first-child { transform: rotate(10deg) translate(11%, -8%); }
  :is(a:hover, a:focus-visible) .pool-cover:not(.series) .print:nth-child(2) { transform: rotate(-14deg) translate(-14%, 6%); }
  :is(a:hover, a:focus-visible) .series .print:first-child { transform: translate(-19%, 4%); }
  :is(a:hover, a:focus-visible) .series .print:nth-child(3) { transform: translate(22%, -4%); }
}
html.reduce-motion .print { transition: none; }
</style>
