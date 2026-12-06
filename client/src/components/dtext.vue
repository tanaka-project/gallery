<script setup lang="ts">
import { h, type VNode } from 'vue'
import { RouterLink } from 'vue-router'
import { leadingEmbed, type Block, type Inline } from '@/modules/dtext'
import { galleryLink, postLink } from '@/modules/boards'
import { plainClick } from '@/modules/galleryNavigation'
import { shownBlurredRatings } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import PostTile from '@/components/post.vue'

const props = defineProps<{
  blocks: Block[]
  board: string
  wikiHref: (title: string) => string
  /** Example pictures by id; missing ones show as plain post links. */
  posts?: Map<number, Post>
}>()

function example(id: number, inGallery = false) {
  const post = props.posts?.get(id)
  if (!post) return h(RouterLink, { to: postLink(props.board, id) }, () => `post #${id}`)
  const { width, height } = post.dimensions
  const ratio = width > 0 && height > 0 ? width / height : 1
  return h(PostTile, {
    class: inGallery ? 'dtext-example' : 'dtext-example is-inline',
    style: { '--ratio': ratio },
    data: post,
    to: postLink(props.board, id),
    crop: inGallery,
    censor: { ratings: shownBlurredRatings.value }
  })
}

/** A caption after an example drops Danbooru's ": " separator. */
function caption(children: Inline[]) {
  const rest = children.slice(children.findIndex((node) => typeof node === 'object' && node.kind === 'embed') + 1)
  if (typeof rest[0] === 'string') rest[0] = rest[0].replace(/^\s*[:\-–—]?\s*/, '')
  return rest
}

const emit = defineEmits<{ wiki: [title: string] }>()

function inline(nodes: Inline[]): (VNode | string)[] {
  return nodes.map((node) => {
    if (typeof node === 'string') return node
    switch (node.kind) {
      case 'br': return h('br')
      case 'b': return h('strong', inline(node.children))
      case 'i': return h('em', inline(node.children))
      case 'u': return h('u', inline(node.children))
      case 's': return h('s', inline(node.children))
      case 'tn': return h('small', { class: 'dtext-note' }, inline(node.children))
      case 'spoiler': return h('span', { class: 'dtext-spoiler', tabindex: 0 }, inline(node.children))
      // A plain click reads the linked page in the card; a new tab opens it on the board.
      case 'wiki': return h('a', {
        href: props.wikiHref(node.title),
        class: 'dtext-wiki',
        onClick: (event: MouseEvent) => {
          if (!plainClick(event)) return
          event.preventDefault()
          emit('wiki', node.title)
        }
      }, node.label)
      case 'search': return h(RouterLink, { to: galleryLink(props.board, { tags: node.tags }) }, () => node.label)
      case 'post': return h(RouterLink, { to: postLink(props.board, node.id) }, () => `post #${node.id}`)
      case 'embed': return example(node.id)
      case 'link': return h('a', { href: node.href, target: '_blank', rel: 'noopener noreferrer nofollow' }, inline(node.label))
    }
  })
}

function blocks(list: Block[]): VNode[] {
  return list.map((block) => {
    switch (block.kind) {
      case 'p': return h('p', inline(block.children))
      // The card's title is the h2, so the page's own headings start below it.
      case 'h': return h(`h${Math.min(6, Math.max(3, block.level - 1))}`, { class: 'dtext-heading' }, inline(block.children))
      // A list of examples reads as a small gallery with captions.
      case 'list': return block.items.every((item) => leadingEmbed(item.children))
        ? h('ul', { class: 'dtext-gallery' }, block.items.map((item) => h('li', [
          example(leadingEmbed(item.children)!.id, true),
          h('span', { class: 'dtext-caption' }, inline(caption(item.children)))
        ])))
        : h('ul', block.items.map((item) =>
        h('li', { style: item.depth > 1 ? { marginInlineStart: `${(item.depth - 1) * 1.1}rem` } : undefined }, inline(item.children))))
      case 'quote': return h('blockquote', blocks(block.children))
      case 'expand': return h('details', [h('summary', block.title), ...blocks(block.children)])
      case 'code': return h('pre', [h('code', block.text)])
    }
  })
}

const DTextBody = () => blocks(props.blocks)
</script>

<template>
  <div class="dtext"><DTextBody /></div>
</template>

<style scoped>
.dtext { display: grid; gap: 0.6rem; line-height: 1.55; overflow-wrap: anywhere; }
.dtext :deep(p) { margin: 0; }
.dtext :deep(.dtext-heading) { margin: 0.6rem 0 0; font-size: 0.95rem; font-weight: 800; }
.dtext :deep(ul) { display: grid; gap: 0.15rem; margin: 0; padding-inline-start: 1.1rem; }
.dtext :deep(li::marker) { color: hsl(var(--primary-light)); }
.dtext :deep(a) { color: hsl(var(--primary-text)); text-underline-offset: 0.2em; }
.dtext :deep(.dtext-wiki) { text-decoration-style: dotted; }
.dtext :deep(blockquote) {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding-inline-start: 0.9rem;
  border-inline-start: 2px solid hsl(var(--neutral-light) / 18%);
  color: hsl(var(--text-muted));
}
.dtext :deep(details) { display: grid; gap: 0.5rem; }
.dtext :deep(summary) { cursor: pointer; font-weight: 700; color: hsl(var(--text-muted)); }
.dtext :deep(pre) {
  margin: 0;
  padding: 0.6rem 0.8rem;
  overflow-x: auto;
  border-radius: var(--radius-s);
  background: hsl(var(--surface-sunken) / 55%);
  font-size: 0.8rem;
}
.dtext :deep(.dtext-gallery) {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
  gap: 0.75rem 0.6rem;
  padding: 0;
  list-style: none;
}
.dtext :deep(.dtext-gallery li) { display: grid; align-content: start; gap: 0.3rem; min-width: 0; }
.dtext :deep(.dtext-caption) { color: hsl(var(--text-muted)); font-size: 0.75rem; line-height: 1.35; }
.dtext :deep(.dtext-example) {
  border-radius: var(--radius-s);
  --tile-frame: inset 0 0 0 1px hsl(0deg 0% 100% / 9%);
}
.dtext :deep(.dtext-gallery .dtext-example) { width: 100%; }
/* Inside a sentence, a picture as tall as a few lines. */
.dtext :deep(.dtext-example.is-inline) {
  display: inline-block;
  height: 6rem;
  width: calc(6rem * var(--ratio, 1));
  max-width: 100%;
  margin-block: 0.25rem;
  vertical-align: middle;
}
.dtext :deep(.dtext-note) { color: hsl(var(--text-muted)); }
.dtext :deep(.dtext-spoiler) {
  border-radius: 0.25rem;
  background: hsl(var(--neutral-light) / 85%);
  color: transparent;
  transition: color 150ms, background-color 150ms;
}
.dtext :deep(.dtext-spoiler:is(:hover, :focus)) { background: transparent; color: inherit; }
</style>
