<script setup lang="ts">
import { computed, ref } from 'vue'
import { publicPreview } from '@/modules/albums'
import { blurred, mediaReferrer } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import albumIcon from '@/assets/gallery/album.svg'

// The first image is always on top. Albums already have resolved preview URLs.
const props = defineProps<{ posts?: Post[]; previews?: string[]; series?: boolean }>()
const failed = ref(new Set<string>())
const images = computed(() => {
  const sources = props.previews?.map(url => ({ url, blur: false })) ?? props.posts?.map(post => {
    const medium = publicPreview(post, 'medium')
    return { url: medium && failed.value.has(medium) ? post.files.preview : medium, blur: blurred(post) }
  }) ?? []
  return sources.flatMap(({ url, blur }) => url && !failed.value.has(url) ? [{ url, blur }] : []).slice(0, 3)
})
</script>

<template>
  <div class="print-stack" :class="{ series, album: previews }" aria-hidden="true">
    <TransitionGroup name="print">
      <span v-for="image in images" :key="image.url" class="print">
        <span class="photo">
          <img :src="image.url" alt="" loading="lazy" :referrerpolicy="mediaReferrer(image.url)"
            :class="{ blurred: image.blur }" @error="failed.add(image.url)">
        </span>
      </span>
    </TransitionGroup>
    <span v-if="!images.length" class="print empty">
      <img v-if="previews" :src="albumIcon" alt="">
      <Icon v-else name="page-pools" thickness="1.5" />
    </span>
  </div>
</template>

<style scoped>
.print-stack {
  position: relative;
  isolation: isolate;
  aspect-ratio: 1;
  width: 100%;
  perspective: 50rem;
  --paper: hsl(var(--neutral-light));
  --ink: var(--surface-sunken);
}
.print {
  position: absolute;
  inset: 12% 15%;
  background: linear-gradient(125deg, white, var(--paper) 60%, #dedad2);
  border-radius: 1.4%;
  box-shadow: 0 1px 2px hsl(var(--ink) / 55%), 0 .4rem .8rem hsl(var(--ink) / 36%);
  transition: transform var(--dur-glide) var(--ease-out-soft);
  transform: rotate(6deg) translate(5%, -2%);
  z-index: 3;
}
.photo { position: absolute; inset: 4% 4% 13%; overflow: hidden; }
.photo img { width: 100%; height: 100%; object-fit: cover; }
.photo::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(132deg, #fff3, transparent 38%, transparent 76%, #fff1);
  box-shadow: inset 0 0 1px #0006;
}
.blurred { filter: blur(10px) saturate(.8); transform: scale(1.3); }
.print:nth-child(2) { z-index: 2; transform: translate(-9%, 2%) rotate(-12deg); }
.print:nth-child(3) { z-index: 1; transform: translate(6%, 5%) rotate(14deg); }
.print:only-child { transform: rotate(3deg); }

/* Bound pages share a spine. The lit paper edges and a narrow gutter
   give the stack depth even when only the front image is available. */
.series .print {
  inset: 9% 20%;
  border-radius: 1% 3% 3% 1%;
  transform-origin: left center;
  transform: translate(-6%, 2%) rotateY(-7deg);
  box-shadow: 1px 1px 0 #ccc6bc, 2px 2px 0 var(--paper), 3px 3px 0 #aaa69d,
    4px 4px 0 var(--paper), .4rem .6rem .8rem hsl(var(--ink) / 50%);
}
.series .photo { inset: 1.2% 1.6%; }
.series .photo img { object-position: center top; }
.series .photo::after {
  background: linear-gradient(90deg, #0004, #fff3 2%, #0002 4%, transparent 8%, transparent 94%, #fff2);
}
.series .print:nth-child(2) { transform: translate(-2%, 0) rotateY(-5deg); }
.series .print:nth-child(3) { transform: translate(2%, -2%) rotateY(-3deg); }
.album .print, .print.empty {
  inset: 14%;
  background: hsl(var(--surface-raised));
  border-radius: var(--radius-s);
}
.album .photo { inset: 3px; border-radius: calc(var(--radius-s) - 3px); }
.empty { display: grid; place-items: center; color: hsl(var(--text-muted)); }
.empty img { width: 2.5rem; opacity: .5; }
@media (hover: hover) {
  a:is(:hover, :focus-visible) .print-stack:not(.series) .print:first-child { transform: translate(4%, -8%) rotate(2deg); }
  a:is(:hover, :focus-visible) .print-stack:not(.series) .print:nth-child(2) { transform: translate(-14%, 4%) rotate(-17deg); }
  a:is(:hover, :focus-visible) .print-stack:not(.series) .print:nth-child(3) { transform: translate(13%, 6%) rotate(18deg); }
  a:is(:hover, :focus-visible) .series .print:first-child { transform: translate(-9%, 2%) rotateY(-22deg); }
  a:is(:hover, :focus-visible) .series .print:nth-child(3) { transform: translate(5%, -2%); }
}
.print-enter-active, .print-leave-active { transition: opacity var(--dur-snap) var(--ease-out-soft); }
.print-enter-from, .print-leave-to { opacity: 0; }
html.reduce-motion .print { transition: none; }
</style>
