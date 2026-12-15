<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { previewMotion } from '@/modules/printMotion'
import { publicPreview } from '@/modules/albums'
import { blurred, mediaReferrer } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import albumIcon from '@/assets/gallery/album.svg'

// The first image is always on top. Albums already have resolved preview URLs.
const props = defineProps<{ posts?: Post[]; previews?: string[]; series?: boolean }>()
const failed = ref(new Set<string>())
// Fit the picture inside its mat without forcing every print to be square.
// The image occupies 92% of the paper width and 83% of its height.
function mat(post: Post) {
  const { width, height } = post.dimensions
  const aspect = width > 0 && height > 0 ? width / height * .83 / .92 : .8
  const ratio = Math.min(1.8, Math.max(.54, aspect))
  return { width: Math.min(64, 72 * ratio) + '%', height: Math.min(72, 64 / ratio) + '%' }
}

const images = computed(() => {
  const sources = props.previews?.map(url => ({ url, blur: false, style: undefined })) ?? props.posts?.map(post => {
    const preview = publicPreview(post, 'small')
    return { url: preview && failed.value.has(preview) ? post.files.preview : preview, blur: blurred(post), style: props.series ? undefined : mat(post) }
  }) ?? []
  return sources.flatMap(({ url, blur, style }) => url && !failed.value.has(url) ? [{ url, blur, style }] : []).slice(0, 3)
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
  <div class="print-stack" :class="{ series, album: previews }" aria-hidden="true"
    @pointerenter="point" @pointermove="point" @pointerleave="motion?.leave()" @pointercancel="reset">
    <TransitionGroup name="print">
      <span v-for="image in images" :key="image.url" class="print" :style="image.style">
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
  container-type: inline-size;
  aspect-ratio: 1;
  width: 100%;
  --paper: hsl(var(--neutral-light));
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
.print-stack:has(canvas) .print { display: none; }
.print {
  pointer-events: none;
  position: absolute;
  inset: 12% 15%;
  background: linear-gradient(125deg, white, var(--paper) 60%, #dedad2);
  border-radius: 1.4%;
  outline: 1px solid hsl(var(--ink) / 14%);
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
}
.blurred { filter: blur(10px) saturate(.8); transform: scale(1.3); }
.print:nth-child(2) { z-index: 2; transform: translate(-9%, 2%) rotate(-12deg); }
.print:nth-child(3) { z-index: 1; transform: translate(6%, 5%) rotate(14deg); }
.print:only-child { transform: rotate(3deg); }

.print-stack:not(.series, .album) .print:not(.empty) {
  inset: 0;
  margin: auto;
  transform: translate(3cqw, -1.5cqw) rotate(6deg);
}
.print-stack:not(.series, .album) .print:nth-child(2) { transform: translate(-7.5cqw, 3.5cqw) rotate(-13deg); }
.print-stack:not(.series, .album) .print:nth-child(3) { transform: translate(7.5cqw, 3.5cqw) rotate(13deg); }

/* Closed book and the first frame of the spread share a silhouette. */
.series .print {
  inset: 12.4% 22.35%;
  border-radius: 1% 3% 3% 1%;
  transform: none;
}
.series .print:not(:first-child) { visibility: hidden; }
.series .photo { inset: 1.2% 1.6%; }
.series .photo img { object-position: center top; }
.series .photo::after {
  background: linear-gradient(90deg, #0003, #fff2 2%, #0001 4%, transparent 8%);
}
.series .print:first-child::before {
  content: '';
  position: absolute;
  inset: 1% -4% -1% 100%;
  background: repeating-linear-gradient(90deg, #ccc6bc 0 1px, var(--paper) 1px 3px);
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
html:not(.no-lighting, .reduce-motion) .fanning .photo::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  background: radial-gradient(ellipse at var(--shine-x) var(--shine-y), #fff4, transparent 62%);
}
@media (hover: hover) {
  a:is(:hover, :focus-visible) .album .print:first-child { transform: translate(4%, -8%) rotate(2deg); }
  a:is(:hover, :focus-visible) .album .print:nth-child(2) { transform: translate(-14%, 4%) rotate(-17deg); }
  a:is(:hover, :focus-visible) .album .print:nth-child(3) { transform: translate(13%, 6%) rotate(18deg); }
}
.print-enter-active, .print-leave-active { transition: opacity var(--dur-snap) var(--ease-out-soft); }
.print-enter-from, .print-leave-to { opacity: 0; }
html.reduce-motion .print-stack .print { transition: none; }
</style>
