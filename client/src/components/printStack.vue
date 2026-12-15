<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { lightingEnabled, reduceMotion } from '@/modules/interfaceSettings'
import { publicPreview } from '@/modules/albums'
import { blurred, mediaReferrer } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import albumIcon from '@/assets/gallery/album.svg'

// The first image is always on top. Albums already have resolved preview URLs.
const props = defineProps<{ posts?: Post[]; previews?: string[]; series?: boolean }>()
const failed = ref(new Set<string>())
const images = computed(() => {
  const sources = props.previews?.map(url => ({ url, blur: false })) ?? props.posts?.map(post => {
    const preview = publicPreview(post, 'small')
    return { url: preview && failed.value.has(preview) ? post.files.preview : preview, blur: blurred(post) }
  }) ?? []
  return sources.flatMap(({ url, blur }) => url && !failed.value.has(url) ? [{ url, blur }] : []).slice(0, 3)
})

// A fixed hit area keeps a moving sheet from changing the pointer coordinates.
// Only the active cover updates, once per frame. The actual photo changes
// at the boundaries between zones, independently of lighting and motion.
const active = ref(-1)
let frame = 0
let x = 0
let y = 0

function point(event: PointerEvent) {
  if (props.previews || event.pointerType !== 'mouse' || !images.value.length) return
  const root = event.currentTarget as HTMLElement
  x = event.clientX
  y = event.clientY
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const box = root.getBoundingClientRect()
    if (!box.width || !box.height) return
    const u = Math.min(1, Math.max(0, (x - box.left) / box.width))
    const v = Math.min(1, Math.max(0, (y - box.top) / box.height))
    const count = images.value.length
    const zone = Math.min(count - 1, Math.floor(u * count))
    // Photos are arranged left, centre (the cover), right.
    active.value = !props.series && count > 1 && zone < 2 ? 1 - zone : zone
    if (reduceMotion()) return
    root.style.setProperty('--tilt-x', (0.5 - v) * 12 + 'deg')
    root.style.setProperty('--tilt-y', (u - 0.5) * 14 + 'deg')
    if (lightingEnabled()) {
      root.style.setProperty('--shine-x', u * 100 + '%')
      root.style.setProperty('--shine-y', v * 100 + '%')
    }
  })
}

function rest() {
  cancelAnimationFrame(frame)
  frame = 0
  active.value = -1
}
onDeactivated(rest)
onBeforeUnmount(rest)
</script>

<template>
  <div class="print-stack" :class="{ series, album: previews, browsing: active >= 0 }" aria-hidden="true"
    @pointermove="point" @pointerleave="rest" @pointercancel="rest">
    <TransitionGroup name="print">
      <span v-for="(image, index) in images" :key="image.url" class="print"
        :class="{ picked: index === active, turned: series && index < active }">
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
  --tilt-x: 0deg;
  --tilt-y: 0deg;
  --paper: hsl(var(--neutral-light));
  --ink: var(--surface-sunken);
}
/* One contact shadow for the object, independent of the number of pictures. */
.print-stack::before {
  content: '';
  position: absolute;
  inset: 14% 15% 11%;
  box-shadow: 0 .45rem .8rem hsl(var(--ink) / 42%);
  transform: rotate(4deg);
}
.series::before {
  inset: 10% 18% 8% 18%;
  transform: none;
  border-radius: 1% 3% 3% 1%;
  background: repeating-linear-gradient(90deg, #ccc6bc 0 1px, var(--paper) 1px 3px);
}
.print {
  pointer-events: none;
  position: absolute;
  inset: 12% 15%;
  background: linear-gradient(125deg, white, var(--paper) 60%, #dedad2);
  border-radius: 1.4%;
  outline: 1px solid hsl(var(--ink) / 14%);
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
  transform: translate(-5%, 1%);
}
.series:has(.photo)::after {
  content: '';
  position: absolute;
  left: 28%;
  bottom: 3%;
  width: 5%;
  height: 9%;
  background: var(--primary-gradient);
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 74%, 0 100%);
}
.series .photo { inset: 1.2% 1.6%; }
.series .photo img { object-position: center top; }
.series .photo::after {
  background: linear-gradient(90deg, #0004, #fff3 2%, #0002 4%, transparent 8%, transparent 94%, #fff2);
}
.series .print:nth-child(2) { transform: translate(-2%, 0); }
.series .print:nth-child(3) { transform: translate(1%, -1%); }
.album .print, .print.empty {
  inset: 14%;
  background: hsl(var(--surface-raised));
  border-radius: var(--radius-s);
}
.album .photo { inset: 3px; border-radius: calc(var(--radius-s) - 3px); }
.empty { display: grid; place-items: center; color: hsl(var(--text-muted)); }
.empty img { width: 2.5rem; opacity: .5; }
/* Tilt the selected print under the light. The glare sits over the
   already censored image and never samples an unblurred copy. */
html:not(.no-lighting, .reduce-motion) .browsing .picked .photo::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  background: radial-gradient(ellipse at var(--shine-x) var(--shine-y), #fff5, transparent 62%);
}
.browsing:not(.series) .print:first-child { transform: translate(0, 6%) rotate(2deg); }
.browsing:not(.series) .print:nth-child(2) { transform: translate(-14%, 4%) rotate(-17deg); }
.browsing:not(.series) .print:nth-child(3) { transform: translate(13%, 6%) rotate(18deg); }
.browsing:not(.series) .print.picked {
  z-index: 4;
  transform: perspective(36rem) translateY(-6%) rotateX(var(--tilt-x)) rotateY(var(--tilt-y));
}
.series.browsing .print.picked {
  transform: perspective(36rem) translate(-5%, 1%) rotateX(var(--tilt-x)) rotateY(var(--tilt-y));
}
.series .print.turned {
  transform: perspective(36rem) translate(-5%, 1%) rotateY(-90deg);
  backface-visibility: hidden;
  opacity: 0;
  transition: transform var(--dur-glide) var(--ease-out-soft), opacity 0s var(--dur-glide);
}
@media (hover: hover) {
  a:is(:hover, :focus-visible) .album .print:first-child { transform: translate(4%, -8%) rotate(2deg); }
  a:is(:hover, :focus-visible) .album .print:nth-child(2) { transform: translate(-14%, 4%) rotate(-17deg); }
  a:is(:hover, :focus-visible) .album .print:nth-child(3) { transform: translate(13%, 6%) rotate(18deg); }
}
.print-enter-active, .print-leave-active { transition: opacity var(--dur-snap) var(--ease-out-soft); }
.print-enter-from, .print-leave-to { opacity: 0; }
html.reduce-motion .print-stack .print { transition: none; }
html.reduce-motion .browsing:not(.series) .print { transform: none; }
html.reduce-motion .series.browsing .print.picked { transform: translate(-5%, 1%); }
</style>
