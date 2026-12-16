<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { poolPaper } from '@/modules/poolPaper'
import { previewMotion, printPose } from '@/modules/printMotion'
import { publicPreview } from '@/modules/albums'
import { blurred, mediaReferrer } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import albumIcon from '@/assets/gallery/album.svg'

// The first image is always on top. Albums already have resolved preview URLs.
const props = defineProps<{ posts?: Post[]; previews?: string[]; series?: boolean; poolKey?: string }>()
const failed = ref(new Set<string>())
function mat(post: Post, index: number) {
  const { width, height } = post.dimensions
  const aspect = width > 0 && height > 0 ? width / height : .8
  const ratio = Math.min(1.8, Math.max(.54, aspect))
  return {
    transform: printPose(props.poolKey ?? String(post.id), index),
    width: Math.min(64, 72 * ratio) + '%',
    height: Math.min(72, 64 / ratio) + '%'
  }
}

const paper = computed(() => poolPaper(props.poolKey ?? ''))
const images = computed(() => {
  if (props.previews) return props.previews.filter(url => url && !failed.value.has(url)).slice(0, 3)
    .map(url => ({ url, jacket: undefined, style: undefined }))
  return (props.posts ?? []).flatMap((post, index) => {
    const style = props.series ? undefined : mat(post, index)
    // Select the paper before resolving media, including on fallback.
    if (blurred(post)) {
      return [{ url: props.series ? paper.value.page : paper.value.photo, jacket: props.series ? paper.value.jacket : undefined, style }]
    }
    const preview = publicPreview(post, 'small')
    const url = preview && failed.value.has(preview) ? post.files.preview : preview
    return url && !failed.value.has(url) ? [{ url, jacket: undefined, style }] : []
  }).slice(0, 3)
})

let motion: ReturnType<typeof previewMotion> | undefined
function point(event: PointerEvent) {
  if (props.previews || event.pointerType !== 'mouse' || !images.value.length) return
  motion ??= previewMotion(event.currentTarget as HTMLElement, Boolean(props.series))
  motion.move(event)
}
function reset() {
  motion?.stop()
  motion = undefined
}
// Never keep a cached page after its rating visibility changes.
watch([images, () => props.series], reset, { flush: 'sync' })
onDeactivated(reset)
onBeforeUnmount(reset)
</script>

<template>
  <div class="print-stack" :class="{ series, album: previews, cards: !series && !previews }" aria-hidden="true"
    :style="series ? { '--book-spine': paper.spine, '--book-ribbon': paper.ribbon } : undefined"
    @pointerenter="point" @pointermove="point" @pointerleave="motion?.leave()" @pointercancel="reset">
    <!-- Pool rating changes must remove old images without a leave frame. -->
    <TransitionGroup name="print" :css="!!previews">
      <span v-for="(image, index) in images" :key="index + image.url" class="print" :style="image.style">
        <span class="photo">
          <img :src="image.url" alt="" loading="lazy" :referrerpolicy="mediaReferrer(image.url)"
            @error="failed.add(image.url)">
          <img v-if="!index && image.jacket" class="jacket" :src="image.jacket" alt="">
        </span>
      </span>
    </TransitionGroup>
    <span v-if="series && images.length" class="ribbon" />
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
  container-type: inline-size;
  aspect-ratio: 1;
  width: 100%;
  --ink: var(--surface-sunken);
}
.print-stack :deep(canvas) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 4;
}
.series:has(canvas) .print { display: none; }
.print {
  pointer-events: none;
  position: absolute;
  transform: rotate(6deg) translate(5%, -2%);
  z-index: 3;
}
.photo { position: absolute; inset: 0; overflow: hidden; }
.photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
.photo .jacket { position: absolute; inset: 0; }
.print:nth-child(2) { z-index: 2; transform: translate(-9%, 2%) rotate(-12deg); }
.print:nth-child(3) { z-index: 1; transform: translate(6%, 5%) rotate(14deg); }
.print:only-child { transform: rotate(3deg); }

.cards { overflow: clip; }
.cards .print:not(.empty) {
  inset: 0;
  margin: auto;
  border-radius: var(--radius-s);
  background: hsl(var(--surface-raised));
  overflow: hidden;
  box-shadow: 0 1cqw 2cqw hsl(var(--ink) / 32%);
}

/* Closed book and the first frame of the spread share a silhouette. */
.series .print {
  inset: 12.4% 22.35%;
  border-radius: 4% 0 0 4% / 2.94% 0 0 2.94%;
  background: #faf7ef;
  transform: none;
}
.series .print:not(:first-child) { visibility: hidden; }
.series .photo { inset: 0; border-radius: inherit; }
.series .photo img { object-position: center top; }
.series .photo::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--book-spine);
  width: 4%;
}
.series .print:first-child::before {
  content: '';
  position: absolute;
  inset: .98% -3% 0 96%;
  background: #faf7ef;
  box-shadow: .922cqw 0 var(--book-spine);
}
.ribbon {
  position: absolute;
  pointer-events: none;
  z-index: 5;
  inset: 0 auto auto 0;
  width: 4.22%;
  height: 12.15%;
  transform-origin: top center;
  transform: translate(70.19cqw, 12.39cqw) translateX(-50%) scale(1.18);
  filter: drop-shadow(.3cqw .55cqw .45cqw hsl(var(--ink) / 36%));
}
.ribbon::before {
  content: '';
  position: absolute;
  inset: -3% 0 0;
  border-radius: 12% 12% 0 0;
  background:
    linear-gradient(#fff5, #0002 6%, transparent 16%),
    linear-gradient(90deg, #0002, transparent 12%, #fff2 36%, transparent 88%, #0002),
    var(--book-ribbon);
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
}
.album .print { transition: transform var(--dur-glide) var(--ease-out-soft); }
.album .print, .print.empty {
  inset: 14%;
  background: hsl(var(--surface-raised));
  border-radius: var(--radius-s);
}
.album .photo { inset: 3px; border-radius: calc(var(--radius-s) - 3px); }
.empty { display: grid; place-items: center; color: hsl(var(--text-muted)); }
.empty img { width: 2.5rem; opacity: .5; }
@media (hover: hover) {
  a:is(:hover, :focus-visible) .album .print:first-child { transform: translate(4%, -8%) rotate(2deg); }
  a:is(:hover, :focus-visible) .album .print:nth-child(2) { transform: translate(-14%, 4%) rotate(-17deg); }
  a:is(:hover, :focus-visible) .album .print:nth-child(3) { transform: translate(13%, 6%) rotate(18deg); }
}
.print-enter-active, .print-leave-active { transition: opacity var(--dur-snap) var(--ease-out-soft); }
.print-enter-from, .print-leave-to { opacity: 0; }
html.reduce-motion .album .print { transition: none; }
</style>
