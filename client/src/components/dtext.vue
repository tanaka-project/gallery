<script setup lang="ts">
import { h, type VNode } from 'vue'
import { RouterLink } from 'vue-router'
import type { Block, Inline } from '@/modules/dtext'
import { galleryLink, postLink } from '@/modules/boards'
import { plainClick } from '@/modules/galleryNavigation'

const props = defineProps<{
  blocks: Block[]
  board: string
  wikiHref: (title: string) => string
}>()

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
      case 'list': return h('ul', block.items.map((item) =>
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
.dtext :deep(.dtext-note) { color: hsl(var(--text-muted)); }
.dtext :deep(.dtext-spoiler) {
  border-radius: 0.25rem;
  background: hsl(var(--neutral-light) / 85%);
  color: transparent;
  transition: color 150ms, background-color 150ms;
}
.dtext :deep(.dtext-spoiler:is(:hover, :focus)) { background: transparent; color: inherit; }
</style>
