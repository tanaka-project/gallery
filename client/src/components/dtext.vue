<script setup lang="ts">
import { h, withDirectives, type VNode } from 'vue'
import { RouterLink } from 'vue-router'
import { leadingEmbed, type Block, type Inline, type TableCell } from '@/modules/dtext'
import { galleryLink, poolLink, postLink } from '@/modules/boards'
import { plainClick } from '@/modules/galleryNavigation'
import { wikiTitle } from '@/modules/boards'
import { tagCategoryKey } from '@/modules/tagCategories'
import { shownBlurredRatings } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import PostTile from '@/components/post.vue'
import { vPostPeek } from '@/modules/postPeekLink'

const props = defineProps<{
  blocks: Block[]
  board: string
  wikiHref: (title: string) => string
  /** Example pictures by id; missing ones show as plain links. */
  posts?: Map<number, Post>
  assets?: Map<number, Post>
  /** The board's address, for media assets, which have no page here. */
  boardBase?: string
}>()

const assetHref = (id: number) => props.boardBase ? `${props.boardBase}/media_assets/${id}` : undefined

function example(id: number, asset: boolean, inGallery = false) {
  const post = (asset ? props.assets : props.posts)?.get(id)
  if (!post) return reference(id, asset)
  const { width, height } = post.dimensions
  const ratio = width > 0 && height > 0 ? width / height : 1
  const tile = h(PostTile, {
    class: inGallery ? 'dtext-example' : 'dtext-example is-inline',
    style: { '--ratio': ratio },
    data: post,
    to: asset ? '/' : postLink(props.board, id),
    href: asset ? assetHref(id) : undefined,
    label: asset ? 'Open the example picture on the board' : undefined,
    crop: inGallery,
    // A square frame shows the whole picture; small sprites would crop badly.
    fit: inGallery,
    // Assets have no rating; on tag wikis they are logos and official art.
    censor: asset ? undefined : { ratings: shownBlurredRatings.value }
  })
  return asset ? tile : withDirectives(tile, [[vPostPeek, { board: props.board, id, post }]])
}

/** A post or asset mentioned by number. */
function reference(id: number, asset: boolean) {
  if (!asset) return withDirectives(h(RouterLink, { to: postLink(props.board, id) }, () => `post #${id}`), [[vPostPeek, { board: props.board, id }]])
  const href = assetHref(id)
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, `asset #${id}`) : `asset #${id}`
}

/** A caption after an example drops Danbooru's ": " separator. */
function caption(children: Inline[]) {
  const rest = children.slice(children.findIndex((node) => typeof node === 'object' && node.kind === 'embed') + 1)
  if (typeof rest[0] === 'string') rest[0] = rest[0].replace(/^\s*[:\-–—]?\s*/, '')
  return rest
}

const emit = defineEmits<{ wiki: [title: string, from: HTMLElement] }>()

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
      case 'spoiler': return node.label
        ? h('span', { class: 'dtext-spoiler has-label', tabindex: 0 }, [
          h('span', { class: 'dtext-spoiler-label' }, node.label),
          h('span', { class: 'dtext-spoiler-text' }, inline(node.children))
        ])
        : h('span', { class: 'dtext-spoiler', tabindex: 0 }, inline(node.children))
      // A plain click reads the linked page in the card; a new tab opens it on the board.
      case 'wiki': return h('a', {
        href: props.wikiHref(node.title),
        class: ['dtext-wiki', tagCategoryKey(wikiTitle(node.title)) && `tag-${tagCategoryKey(wikiTitle(node.title))}`],
        onClick: (event: MouseEvent) => {
          if (!plainClick(event)) return
          event.preventDefault()
          emit('wiki', node.title, event.currentTarget as HTMLElement)
        }
      }, node.label)
      case 'search': return h(RouterLink, { to: galleryLink(props.board, { tags: node.tags }) }, () => node.label)
      case 'pool': return h(RouterLink, { to: poolLink(props.board, node.id) }, () => inline(node.label))
      case 'post': return reference(node.id, false)
      case 'asset': return reference(node.id, true)
      case 'embed': return example(node.id, node.asset)
      case 'link': return h('a', { href: node.href, target: '_blank', rel: 'noopener noreferrer nofollow' }, inline(node.label))
    }
  })
}

type Item = Extract<Block, { kind: 'list' }>['items'][number]

// Runs of items that open with an example read as a small gallery with
// captions under the pictures; the other items stay a list around them.
function list(items: Item[]): VNode {
  const runs: { gallery: boolean; items: Item[] }[] = []
  for (const item of items) {
    const gallery = Boolean(leadingEmbed(item.children))
    const last = runs.at(-1)
    if (last && last.gallery === gallery) last.items.push(item)
    else runs.push({ gallery, items: [item] })
  }
  const rendered = runs.map((run) => run.gallery
    ? h('ul', { class: 'dtext-gallery' }, run.items.map((item) => {
      const embed = leadingEmbed(item.children)!
      return h('li', [example(embed.id, embed.asset, true), h('span', { class: 'dtext-caption' }, inline(caption(item.children)))])
    }))
    : h('ul', run.items.map((item) =>
      h('li', { style: item.depth > 1 ? { marginInlineStart: `${(item.depth - 1) * 1.1}rem` } : undefined }, inline(item.children)))))
  return rendered.length === 1 ? rendered[0] : h('div', { class: 'dtext-runs' }, rendered)
}

function cell(item: TableCell) {
  return h(item.header ? 'th' : 'td', { colspan: item.colspan, rowspan: item.rowspan }, inline(item.children))
}

function blocks(content: Block[]): VNode[] {
  return content.map((block) => {
    switch (block.kind) {
      case 'p': return h('p', inline(block.children))
      // The card's title is the h2, so the page's own headings start below it.
      case 'h': return h(`h${Math.min(6, Math.max(3, block.level - 1))}`, { class: 'dtext-heading' }, inline(block.children))
      case 'list': return list(block.items)
      case 'quote': return h('blockquote', blocks(block.children))
      case 'expand': return h('details', [h('summary', block.title), ...blocks(block.children)])
      case 'code': return h('pre', [h('code', block.text)])
      case 'hr': return h('hr')
      case 'figure': return h('figure', { class: 'dtext-figure' }, [
        example(block.id, block.asset, true),
        block.caption.length ? h('figcaption', { class: 'dtext-caption' }, inline(block.caption)) : undefined
      ])
      case 'table': return h('div', { class: 'dtext-table' }, [h('table', [
        block.head.length ? h('thead', block.head.map((row) => h('tr', row.map(cell)))) : undefined,
        h('tbody', block.body.map((row) => h('tr', row.map(cell))))
      ])])
    }
  })
}

const DTextBody = () => blocks(props.blocks)
</script>

<template>
  <div class="dtext"><DTextBody /></div>
</template>

<style scoped>
.dtext { display: grid; gap: var(--space-3); line-height: 1.55; overflow-wrap: anywhere; }
.dtext :deep(p) { margin: 0; }
.dtext :deep(.dtext-heading) { margin: 0.6rem 0 0; font-size: var(--type-heading); font-weight: 700; }
.dtext :deep(ul) { display: grid; gap: var(--space-1); margin: 0; padding-inline-start: 1.1rem; }
.dtext :deep(li::marker) { color: hsl(var(--primary-light)); }
.dtext :deep(a) { text-underline-offset: 0.2em; }
/* Links without a known tag category keep the link colour; the others take
   the global .tag-* colour, as on Danbooru. */
.dtext :deep(a:not([class*='tag-'])) { color: hsl(var(--link)); }
.dtext :deep(.dtext-wiki) {
  text-decoration-style: dotted;
  transition: color var(--dur-glide) var(--ease-out-soft);
}
.dtext :deep(blockquote) {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-inline-start: 0.9rem;
  border-inline-start: 2px solid hsl(var(--neutral-light) / 18%);
  color: hsl(var(--text-muted));
}
.dtext :deep(details) { display: grid; gap: var(--space-2); }
.dtext :deep(summary) { font-weight: 700; color: hsl(var(--text-muted)); }
.dtext :deep(pre) {
  margin: 0;
  padding: 0.6rem 0.8rem;
  overflow-x: auto;
  border-radius: var(--radius-s);
  background: var(--fill-track);
  font-size: var(--type-meta);
}
.dtext :deep(.dtext-runs) { display: grid; gap: var(--space-3); }
.dtext :deep(.dtext-gallery) {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
  gap: var(--space-3);
  padding: 0;
  list-style: none;
}
.dtext :deep(.dtext-gallery li) { display: grid; align-content: start; gap: var(--space-1); min-width: 0; }
.dtext :deep(.dtext-caption) { color: hsl(var(--text-muted)); font-size: var(--type-meta); line-height: 1.35; }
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
.dtext :deep(hr) { width: 100%; margin: 0.3rem 0; border: 0; border-top: 1px solid hsl(var(--neutral-light) / 18%); }
.dtext :deep(.dtext-figure) { display: grid; gap: var(--space-1); width: min(100%, 12rem); margin: 0; }
.dtext :deep(.dtext-table) { max-width: 100%; overflow-x: auto; }
.dtext :deep(table) { border-collapse: collapse; font-size: var(--type-body); }
.dtext :deep(th), .dtext :deep(td) {
  padding: 0.3rem 0.6rem;
  border: 1px solid hsl(var(--neutral-light) / 18%);
  text-align: start;
  vertical-align: top;
}
.dtext :deep(th) { background: hsl(var(--surface-sunken) / 55%); font-weight: 700; }
.dtext :deep(.dtext-note) { color: hsl(var(--text-muted)); }
.dtext :deep(.dtext-spoiler) {
  border-radius: var(--radius-xs);
  background: hsl(var(--neutral-light) / 85%);
  color: transparent;
  transition: color var(--dur-snap), background-color var(--dur-snap);
}
.dtext :deep(.dtext-spoiler:is(:hover, :focus)) { background: transparent; color: inherit; }
/* Links and pictures inside carry colours of their own (tag categories, link
   colour), which a transparent parent does not reach. */
.dtext :deep(.dtext-spoiler:not(.has-label):not(:hover):not(:focus) *) {
  color: transparent !important;
  text-decoration-color: transparent !important;
}
.dtext :deep(.dtext-spoiler:not(.has-label):not(:hover):not(:focus) :is(img, .dtext-example)) { visibility: hidden; }
/* [spoiler=label] shows its label until the text is revealed. */
.dtext :deep(.dtext-spoiler.has-label .dtext-spoiler-text) { display: none; }
.dtext :deep(.dtext-spoiler.has-label .dtext-spoiler-label) { color: hsl(var(--text-muted)); }
.dtext :deep(.dtext-spoiler.has-label:is(:hover, :focus) .dtext-spoiler-text) { display: inline; }
.dtext :deep(.dtext-spoiler.has-label:is(:hover, :focus) .dtext-spoiler-label) { display: none; }
</style>
