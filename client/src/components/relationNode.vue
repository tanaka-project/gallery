<script setup lang="ts">
// One post in the relations diagram: a square tile, a cutout where a connector
// meets it, and the connector's glyph. Only a post directly connected to the
// current one carries a glyph: a rhombus for the parent, a circle for a child.
// Sizes come from the diagram (--size) so the cutout stays in proportion.
import { useRouter } from 'vue-router'
import PostTile from '@/components/post.vue'
import { postLink } from '@/modules/boards'
import { plainClick } from '@/modules/galleryNavigation'
import { shownBlurredRatings } from '@/modules/preferences'
import { Fidelity } from '@/types/common'
import type { Post } from '@/modules/safebooru'

export type NodeGlyph = 'circle-top' | 'circle-left' | 'diamond-bottom' | 'diamond-right'

const props = defineProps<{
  id: number
  boardKey: string
  /** What the post is to the current one, for the accessible name. */
  role: 'Parent' | 'Sibling' | 'Child' | 'Current post'
  post?: Post
  glyph?: NodeGlyph
  current?: boolean
  /** Its post is still being read. */
  pending?: boolean
}>()

const router = useRouter()

/** Hopping between relatives replaces the entry, so Back still leaves for the gallery. */
function open(event: MouseEvent) {
  if (props.current) return event.preventDefault()
  if (!plainClick(event)) return
  event.preventDefault()
  void router.replace(postLink(props.boardKey, props.id))
}
</script>

<template>
  <div class="node" :class="props.glyph ? `has-${props.glyph}` : undefined">
    <div class="node-clip">
      <PostTile
        v-if="props.post"
        :data="props.post"
        :to="postLink(props.boardKey, props.id)"
        :navigate="open"
        :fidelity="Fidelity.Preview"
        :censor="{ ratings: shownBlurredRatings }"
        :label="`${props.role}, post #${props.id}`"
        :aria-current="props.current ? 'true' : undefined"
        crop
        class="node-tile"
      />
      <span v-else class="gone" :class="{ 'is-pending': props.pending }" :role="props.pending ? undefined : 'img'" :aria-label="props.pending ? undefined : `${props.role}, post #${props.id}, no longer available`">
        <template v-if="!props.pending">Not available</template>
      </span>
    </div>
    <span v-if="props.glyph" class="glyph" :class="`glyph-${props.glyph}`" aria-hidden="true" />
  </div>
</template>

<style scoped>
.node {
  position: relative;
  width: var(--size);
  height: var(--size);
}

.node-clip, .node-tile, .gone { display: block; width: 100%; height: 100%; }
.node-tile { border-radius: var(--node-radius); }

/* The tile is cut away around the glyph by the same width as the diagram's
   lines (--line), so the connector reads as plugged in. A real mask lets the
   glass behind the diagram show through. A circle is a radial gradient. A
   rhombus is a conic wedge from its inner corner, which the tile's own edge
   cuts off; its half-diagonal grows by the padding times root two. */
.node {
  --cut-r: calc(var(--glyph) / 2 + var(--line));
  --cut-d: calc(var(--glyph) * 0.5657 + var(--line) * 1.4142);
}
.has-circle-top .node-clip {
  -webkit-mask-image: radial-gradient(circle at 50% 0, transparent var(--cut-r), #000 calc(var(--cut-r) + 0.7px));
  mask-image: radial-gradient(circle at 50% 0, transparent var(--cut-r), #000 calc(var(--cut-r) + 0.7px));
}
.has-circle-left .node-clip {
  -webkit-mask-image: radial-gradient(circle at 0 50%, transparent var(--cut-r), #000 calc(var(--cut-r) + 0.7px));
  mask-image: radial-gradient(circle at 0 50%, transparent var(--cut-r), #000 calc(var(--cut-r) + 0.7px));
}
.has-diamond-bottom .node-clip {
  -webkit-mask-image: conic-gradient(from 135deg at 50% calc(100% - var(--cut-d)), transparent 0deg 89.6deg, #000 90.4deg 360deg);
  mask-image: conic-gradient(from 135deg at 50% calc(100% - var(--cut-d)), transparent 0deg 89.6deg, #000 90.4deg 360deg);
}
.has-diamond-right .node-clip {
  -webkit-mask-image: conic-gradient(from 45deg at calc(100% - var(--cut-d)) 50%, transparent 0deg 89.6deg, #000 90.4deg 360deg);
  mask-image: conic-gradient(from 45deg at calc(100% - var(--cut-d)) 50%, transparent 0deg 89.6deg, #000 90.4deg 360deg);
}

.glyph {
  position: absolute;
  width: var(--glyph);
  height: var(--glyph);
  pointer-events: none;
}
.glyph-circle-top, .glyph-circle-left { background: var(--rel-child); border-radius: 50%; }
.glyph-diamond-bottom, .glyph-diamond-right { background: var(--rel-parent); width: calc(var(--glyph) * 0.8); height: calc(var(--glyph) * 0.8); }
.glyph-circle-top { top: 0; left: 50%; transform: translate(-50%, -50%); }
.glyph-circle-left { top: 50%; left: 0; transform: translate(-50%, -50%); }
.glyph-diamond-bottom { top: 100%; left: 50%; transform: translate(-50%, -50%) rotate(45deg); border-radius: 2px; }
.glyph-diamond-right { top: 50%; left: 100%; transform: translate(-50%, -50%) rotate(45deg); border-radius: 2px; }

.gone {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding: 0.4rem;
  border: 1px dashed hsl(var(--neutral-light) / 32%);
  border-radius: var(--node-radius);
  font-size: 0.7rem;
  line-height: 1.25;
  text-align: center;
  color: hsl(var(--neutral-light) / 62%);
}
.gone.is-pending {
  border-style: solid;
  border-color: transparent;
  background: hsl(var(--neutral-light) / 8%);
  animation: node-pending 1.4s ease-in-out infinite alternate;
}
@keyframes node-pending { to { background: hsl(var(--neutral-light) / 15%); } }
@media (prefers-reduced-motion: reduce) { .gone.is-pending { animation: none; } }
</style>
