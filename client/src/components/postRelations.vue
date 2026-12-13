<script setup lang="ts">
// A post's direct relatives as a small tree with the post in focus: its parent
// above, then its own row (with its siblings), then its children. One relative
// in all is drawn on a single line instead.
//
// Only leaves scroll. The parent and the current post stay in the first column
// and never move, so every line keeps its origin on screen: the siblings and
// the children slide past a shared line that is drawn along the row, one piece
// per tile, so no line is ever measured.
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useIntersectionObserver, useResizeObserver, useScroll } from '@vueuse/core'
import RelationNode from '@/components/relationNode.vue'
import RelationRow from '@/components/relationRow.vue'
import type { Board } from '@/modules/boards'
import type { Post, PostRelations } from '@/modules/safebooru'

const props = defineProps<{
  post: Post
  boardKey: string
  board?: Board
  /** Relatives to draw as they are, without asking the board (the dev page). */
  preset?: PostRelations
  /** The diagram, or two short rows. */
  mode?: 'graph' | 'compact'
}>()
const emit = defineEmits<{ empty: [value: boolean] }>()

const root = ref<HTMLElement>()
const data = shallowRef<PostRelations>()
const failed = ref(false)
const near = ref(false)
const key = computed(() => `${props.boardKey}:${props.post.id}`)
let requested = ''

// The board is asked once the section nears the screen, and again for each post.
useIntersectionObserver(root, ([entry]) => { if (entry?.isIntersecting) near.value = true }, { rootMargin: '400px' })

async function load() {
  if (props.preset) {
    data.value = props.preset
    return
  }
  const wanted = key.value
  if (!props.board || requested === wanted) return
  requested = wanted
  failed.value = false
  try {
    const result = await props.board.relations(props.post)
    if (wanted === key.value) data.value = result
  } catch {
    if (wanted === key.value) {
      failed.value = true
      requested = ''
    }
  }
}

watch(key, () => {
  data.value = undefined
  failed.value = false
  requested = ''
})
watch([near, key, () => props.preset, () => props.board], () => {
  if (near.value || props.preset) void load()
}, { immediate: true })

const parentId = computed(() => props.post.parent)
const parentPost = computed(() => data.value?.parent)
const siblings = computed(() => data.value?.siblings ?? [])
const children = computed(() => data.value?.children ?? [])
const ready = computed(() => Boolean(data.value))
const relativeCount = computed(() => (parentId.value === undefined ? 0 : 1) + siblings.value.length + children.value.length)
/** One relative in all, or not yet known: the short single-line drawing. */
const inline = computed(() => !ready.value || relativeCount.value === 1)
/** In the single line the relative is the parent when that is the one connection. */
const relativeIsParent = computed(() => ready.value ? parentId.value !== undefined : parentId.value !== undefined && !props.post.hasChildren)
const hasChildren = computed(() => ready.value ? children.value.length > 0 : props.post.hasChildren === true)
const role = computed(() => parentId.value !== undefined && hasChildren.value ? 'both' : parentId.value !== undefined ? 'child' : 'parent')

watch([ready, relativeCount], () => emit('empty', ready.value && relativeCount.value === 0), { immediate: true })

const plural = (count: number, one: string, many: string) => `${count}${data.value?.complete === false ? '+' : ''} ${count === 1 ? one : many}`
const summary = computed(() => {
  if (!ready.value) return failed.value ? '' : 'Loading related posts…'
  const parts: string[] = []
  if (parentId.value !== undefined) parts.push(`Child of #${parentId.value}`)
  if (siblings.value.length) parts.push(plural(siblings.value.length, 'sibling', 'siblings'))
  if (children.value.length && props.mode !== 'compact') parts.push(`${parentId.value !== undefined ? 'has' : 'Parent of'} ${plural(children.value.length, 'child', 'children')}`)
  return parts.join(' · ')
})
// The compact view says what its second row is, on a line of its own.
const kidsCaption = computed(() => {
  if (!ready.value) return 'Has children'
  const count = plural(children.value.length, 'child', 'children')
  return parentId.value !== undefined ? `Has ${count}` : `Parent of ${count}`
})

// The compact view: the parent with the siblings and the current post (by id)
// on one row, the current post with its children on the next. Every tile
// carries its role as an outline, since there are no lines to say it.
type Tone = 'parent' | 'child' | 'both'
interface CompactItem {
  key: string
  id: number
  post?: Post
  role: 'Parent' | 'Sibling' | 'Child' | 'Current post'
  tone: Tone
  current?: boolean
  pending?: boolean
}
const compactRows = computed(() => {
  const here = { id: props.post.id, post: props.post, role: 'Current post' as const, tone: role.value as Tone, current: true }
  const rows: { key: string; label: string; items: CompactItem[] }[] = []
  if (parentId.value !== undefined) {
    const parent: CompactItem = {
      key: `p${parentId.value}`, id: parentId.value, post: parentPost.value, role: 'Parent', pending: !ready.value,
      tone: parentPost.value?.parent !== undefined ? 'both' : 'parent'
    }
    const family = [
      ...siblings.value.map((sibling): CompactItem => ({ key: `s${sibling.id}`, id: sibling.id, post: sibling, role: 'Sibling', tone: sibling.hasChildren ? 'both' : 'child' })),
      { ...here, key: 'current' }
    ].sort((a, b) => a.id - b.id)
    rows.push({ key: 'parent', label: 'Parent and siblings', items: [parent, ...family] })
  }
  const kids = ready.value
    ? children.value.map((child): CompactItem => ({ key: `c${child.id}`, id: child.id, post: child, role: 'Child', tone: child.hasChildren ? 'both' : 'child' }))
    : hasChildren.value ? [{ key: 'c-pending', id: 0, role: 'Child' as const, tone: 'child' as const, pending: true }] : []
  if (kids.length) rows.push({ key: 'kids', label: 'Current post and children', items: [{ ...here, key: 'current-kids' }, ...kids] })
  return rows
})

// A row fades out at an edge only as far as it has scrolled away from it, so
// the fade rolls in with the position instead of appearing. The line above the
// tiles is not faded (see the mask on .rel-scroll).
const fadeLength = 28
const siblingRow = ref<HTMLElement>()
const childRow = ref<HTMLElement>()
const siblingScroll = useScroll(siblingRow)
const childScroll = useScroll(childRow)
const measured = ref(0)
useResizeObserver([siblingRow, childRow], () => { measured.value++ })
watch([siblings, children, inline], async () => {
  await nextTick()
  measured.value++
  siblingScroll.measure()
  childScroll.measure()
})
function fadeVars(row: HTMLElement | undefined, scroll: typeof siblingScroll) {
  void measured.value
  const x = scroll.x.value
  const room = row ? row.scrollWidth - row.clientWidth - x : 0
  return {
    '--fs': `${Math.min(Math.max(x, 0), fadeLength)}px`,
    '--fe': `${Math.min(Math.max(room, 0), fadeLength)}px`
  }
}
</script>

<template>
  <div ref="root" class="relations">
    <p v-if="summary" class="rel-summary" role="status">{{ summary }}</p>
    <p v-if="failed" class="rel-summary" role="status">
      Related posts could not be loaded.
      <button type="button" class="button button-m" @click="load">Try again</button>
    </p>

    <div v-if="!failed && mode === 'compact'" class="rel-box cx-box">
      <div class="rel cx" :class="`is-${role}`">
        <template v-for="row in compactRows" :key="row.key">
        <p v-if="row.key === 'kids'" class="rel-summary cx-caption">{{ kidsCaption }}</p>
        <RelationRow :label="row.label" :signature="row.items.map((item) => item.key).join()">
          <li v-for="item in row.items" :key="item.key" class="cx-item" :data-current="item.current ? '' : undefined">
            <div v-if="item.current" class="rel-current" :class="`is-${item.tone}`">
              <span class="rel-frame" aria-hidden="true" />
              <RelationNode :id="item.id" :board-key="boardKey" :post="item.post" :role="item.role" current />
            </div>
            <div v-else class="cx-outline" :class="`is-${item.tone}`">
              <RelationNode :id="item.id" :board-key="boardKey" :post="item.post" :pending="item.pending" :role="item.role" />
            </div>
          </li>
        </RelationRow>
        </template>
      </div>
    </div>

    <div v-else-if="!failed" class="rel-box">
      <div class="rel" :class="`is-${role}`">
        <!-- One relative: a single line, parent on the left. -->
        <div v-if="inline" class="rel-inline" :class="{ 'parent-left': relativeIsParent }">
          <div class="rel-current" :class="`is-${role}`">
            <span class="rel-frame" aria-hidden="true" />
            <RelationNode :id="post.id" :board-key="boardKey" :post="post" role="Current post" current />
          </div>
          <span class="rel-line" aria-hidden="true" />
          <div class="rel-relative">
            <RelationNode
              v-if="relativeIsParent"
              :id="parentId!"
              :board-key="boardKey"
              :post="parentPost"
              :pending="!ready"
              role="Parent"
              glyph="diamond-right"
            />
            <RelationNode
              v-else
              :id="children[0]?.id ?? 0"
              :board-key="boardKey"
              :post="children[0]"
              :pending="!ready"
              role="Child"
              glyph="circle-left"
            />
          </div>
        </div>

        <!-- Several: parent above, the post with its siblings, its children below. -->
        <template v-else>
          <ul v-if="parentId !== undefined" class="rel-solo" aria-label="Parent">
            <li>
              <RelationNode :id="parentId" :board-key="boardKey" :post="parentPost" role="Parent" glyph="diamond-bottom" />
            </li>
          </ul>

          <div class="rel-main" :class="{ 'no-parent': parentId === undefined }">
            <template v-if="parentId !== undefined">
              <span class="rel-trunk-up" aria-hidden="true" />
              <span v-if="siblings.length" class="rel-elbow" aria-hidden="true" />
            </template>
            <div class="rel-current" :class="`is-${role}`">
              <span class="rel-frame" aria-hidden="true" />
              <RelationNode :id="post.id" :board-key="boardKey" :post="post" role="Current post" current />
            </div>
            <div v-if="siblings.length" ref="siblingRow" class="rel-scroll" :style="fadeVars(siblingRow, siblingScroll)">
              <ul class="rel-track" aria-label="Siblings">
                <li v-for="sibling in siblings" :key="sibling.id" class="rel-item">
                  <RelationNode :id="sibling.id" :board-key="boardKey" :post="sibling" role="Sibling" />
                </li>
              </ul>
            </div>
          </div>

          <div v-if="children.length" class="rel-kids">
            <span class="rel-trunk-down" aria-hidden="true" />
            <span class="rel-elbow is-kids" aria-hidden="true" />
            <div ref="childRow" class="rel-scroll" :style="fadeVars(childRow, childScroll)">
              <ul class="rel-track" aria-label="Children">
                <li v-for="(child, index) in children" :key="child.id" class="rel-item" :class="{ 'is-first': index === 0 }">
                  <RelationNode :id="child.id" :board-key="boardKey" :post="child" role="Child" glyph="circle-top" />
                </li>
              </ul>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.relations { container-type: inline-size; }

.rel-summary {
  margin: 0 0 0.5rem;
  font-size: var(--type-meta);
  color: hsl(var(--neutral-light) / 68%);
}

/* Room for the current post's frame, which reaches past its tile. */
.rel-box { padding: 0.45rem; }

.rel {
  --rel-parent: hsl(172 38% 56%);
  --rel-child: hsl(24 78% 61%);
  --g: 0.7rem;
  --gv-n: 2.5;
  --bus-n: 1.65;
  --gv: calc(var(--gv-n) * 1rem);
  --bus: calc(var(--bus-n) * 1rem);
  --drop: calc(var(--gv) - var(--bus));
  --line: 3px;
  --elbow: 0.55rem;
  --node-radius: var(--radius-s);
  --size: clamp(4.25rem, calc((100cqw - 0.9rem - 2 * var(--g)) / 3), 7.5rem);
  --glyph: calc(var(--size) * 0.125);
  /* One width for the lines, the frame, the gap inside it and the connector cutout. */
  --frame: var(--line);
  --ring: var(--line);
  position: relative;
}

/* The current post: framed in its role colour, as a gradient when it is both,
   with the colours where the lines arrive (child end up, parent end down). */
.rel-current { position: relative; z-index: 2; flex: 0 0 var(--size); width: var(--size); height: var(--size); }
.rel-frame {
  position: absolute;
  inset: calc(-1 * (var(--frame) + var(--ring)));
  border-radius: calc(var(--node-radius) + var(--frame) + var(--ring));
  background: var(--rel-parent);
}
.rel-frame::after {
  content: '';
  position: absolute;
  inset: var(--frame);
  border-radius: calc(var(--node-radius) + var(--ring));
  background: hsl(var(--compl-background));
}
.rel-current.is-child .rel-frame { background: var(--rel-child); }
.rel-current.is-both .rel-frame { background: linear-gradient(to bottom, var(--rel-child), var(--rel-parent)); }
.rel-current > :not(.rel-frame) { position: relative; }

.rel-solo { display: block; margin: 0; padding: 0; list-style: none; }
.rel-solo > li { width: var(--size); }

/* One line: parent, connector, child. */
.rel-inline { display: flex; align-items: center; }
.rel-inline .rel-line {
  order: 2;
  flex: 0 0 calc(var(--size) * 0.55);
  height: var(--line);
  background: linear-gradient(to right, var(--rel-parent), var(--rel-child));
}
.rel-inline .rel-current { order: 1; }
.rel-inline .rel-relative { order: 3; }
.rel-inline.parent-left .rel-current { order: 3; }
.rel-inline.parent-left .rel-relative { order: 1; }

/* The current post's row: it is fixed, the siblings scroll beside it. The gap
   above it holds the line down from the parent. */
.rel-main { position: relative; display: flex; align-items: flex-start; }
.rel-main > .rel-current { margin-top: var(--gv); }
.rel-main.no-parent > .rel-current { margin-top: 0; }

.rel-trunk-up, .rel-trunk-down {
  position: absolute;
  left: calc(var(--size) / 2 - var(--line) / 2);
  z-index: 2;
  width: var(--line);
}
/* Each trunk runs between the outer edge of the current post's frame and the
   next post, and finishes its gradient before the level where the side line
   turns, so a solid child colour meets that line and the scrolling row. */
.rel-trunk-up {
  top: 0;
  height: calc(var(--gv) - var(--frame) - var(--ring));
  background: linear-gradient(to bottom, var(--rel-parent), var(--rel-child) calc(var(--bus) - var(--elbow)), var(--rel-child));
}
.rel-trunk-down {
  top: calc(var(--frame) + var(--ring));
  height: calc(var(--bus) - var(--frame) - var(--ring) + 1px);
  background: linear-gradient(to bottom, var(--rel-parent), var(--rel-child) calc(var(--bus) - var(--elbow) - var(--frame) - var(--ring)), var(--rel-child));
}

/* Where a row's line leaves the trunk: it comes down the trunk from above and
   turns right at the bus level, as in a family tree. Siblings' line runs on to
   the scroller; the children's is only the corner, their own pieces go on. */
.rel-elbow {
  position: absolute;
  z-index: 1;
  top: calc(var(--bus) - var(--elbow));
  left: calc(var(--size) / 2 - var(--line) / 2);
  width: calc(var(--size) / 2 + var(--g) + var(--line) / 2);
  height: calc(var(--elbow) + var(--line));
  box-sizing: border-box;
  border-left: var(--line) solid var(--rel-child);
  border-bottom: var(--line) solid var(--rel-child);
  border-bottom-left-radius: var(--elbow);
}
.rel-elbow.is-kids { width: calc(var(--elbow) + var(--line)); }

.rel-kids { position: relative; }

/* A scrolling row. Its top padding is the gap that holds the line, which is
   why the line is drawn inside it and scrolls with the tiles. */
.rel-scroll {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scrollbar-width: none;
  padding: var(--gv) 0 0.45rem;
}
.rel-main > .rel-scroll { margin-left: var(--g); }
.rel-scroll::-webkit-scrollbar { display: none; }
/* The top band (the line) is always opaque; the tiles below fade at the edges
   by as much as the row has scrolled. */
.rel-scroll {
  --fs: 0px;
  --fe: 0px;
  -webkit-mask-image: linear-gradient(#000, #000), linear-gradient(to right, transparent, #000 var(--fs), #000 calc(100% - var(--fe)), transparent);
  mask-image: linear-gradient(#000, #000), linear-gradient(to right, transparent, #000 var(--fs), #000 calc(100% - var(--fe)), transparent);
  -webkit-mask-size: 100% calc(var(--gv) + 2px), 100% calc(100% - var(--gv));
  mask-size: 100% calc(var(--gv) + 2px), 100% calc(100% - var(--gv));
  -webkit-mask-position: 0 0, 0 100%;
  mask-position: 0 0, 0 100%;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
}

.rel-track { display: flex; gap: var(--g); margin: 0; padding: 0; list-style: none; width: max-content; }
.rel-item { position: relative; flex: 0 0 var(--size); scroll-snap-align: start; }

/* Each tile draws the stretch of line from the one before it to itself, and
   the drop into its own top. The last one turns the corner, the rest pass the
   line on. */
.rel-item::before {
  content: '';
  position: absolute;
  z-index: 1;
  top: calc(-1 * var(--drop));
  height: var(--drop);
  left: calc(-1 * (var(--size) / 2 + var(--g)));
  width: calc(var(--size) + var(--g) + var(--line) / 2);
  box-sizing: border-box;
  border-top: var(--line) solid var(--rel-child);
  border-right: var(--line) solid var(--rel-child);
  pointer-events: none;
}
.rel-item:last-child::before { border-top-right-radius: var(--elbow); }
/* The static corner covers the first stretch of the children's line. */
.rel-kids .rel-item:nth-child(2)::before {
  left: calc(-1 * (var(--size) / 2 + var(--g)) + var(--elbow));
  width: calc(var(--size) + var(--g) + var(--line) / 2 - var(--elbow));
}
.rel-item.is-first::before {
  left: calc(var(--size) / 2 - var(--line) / 2);
  width: var(--line);
  border: 0;
  background: var(--rel-child);
}

/* Compact: smaller tiles, each with its role as a thin outline. The current
   post keeps the diagram's frame, on a lighter plate. */
.cx { --size: 4.5rem; --outline: 2px; }
.rel-box.cx-box { padding: 0; }
.cx-item { flex: none; }
.cx-caption { margin: 0.35rem 0 0.5rem; }
/* The same footprint as an outlined tile, so a row's tiles line up. */
.cx .rel-current { margin: var(--outline); }
.cx-outline {
  padding: var(--outline);
  border-radius: calc(var(--node-radius) + var(--outline));
  background: var(--rel-parent);
}
.cx-outline.is-child { background: var(--rel-child); }
.cx-outline.is-both { background: linear-gradient(to bottom, var(--rel-child), var(--rel-parent)); }
.cx .rel-frame::after { background: color-mix(in srgb, hsl(var(--neutral-light)) 16%, hsl(var(--compl-background))); }
.cx-outline > .node, .cx .rel-current > .node { width: var(--size); height: var(--size); }
</style>
