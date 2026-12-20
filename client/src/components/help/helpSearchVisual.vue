<script setup lang="ts">
import HelpPreview from '@/components/help/helpPreview.vue'
import SearchPanel, { type SearchPanelPreview } from '@/components/searchPanel.vue'
import PostInfoTags from '@/components/postInfoTags.vue'
import TagGlyph from '@/components/tagGlyph.vue'

// Live previews of the real SearchPanel and PostInfoTags components fed with
// example data inside HelpPreview so Help always matches the real UI.
defineProps<{ kind: 'anatomy' | 'tag-tools' }>()

const searchPreview: SearchPanelPreview = {
  scopeLabel: 'Danbooru',
  scopeKind: 'danbooru2',
  input: 'blue hair',
  terms: ['scenery', '-animated'],
  criteria: [{ id: 'width', value: ['1920'] }],
  order: 'score',
  ratings: ['safe', 'sensitive'],
  hideRegion: true
}

const exampleTagGroups = [
  { key: 'artist', label: 'Artist', tags: ['hiroyama_hiroshi'] },
  { key: 'general', label: 'General', tags: ['blue_hair', 'snow'] }
]
</script>

<template>
  <HelpPreview
    v-if="kind === 'anatomy'"
    label="Example search panel with tags, exclusion, rating filter, sorting and criteria"
    max-height="25rem"
    fade
  >
    <div class="search-slice">
      <SearchPanel :preview="searchPreview" />
    </div>
    <template #caption>
      <div class="preview-legend">
        <span><strong>Tags &amp; exclusions:</strong> spaces become underscores automatically, and excluded tags stay visibly marked.</span>
        <span><strong>Filters &amp; criteria:</strong> ratings, sort order, and criteria live separately from tags and translate per board.</span>
      </div>
    </template>
  </HelpPreview>

  <HelpPreview
    v-else
    label="Example post tags with artist info, wiki, add and exclude tools"
  >
    <div class="tags-slice">
      <PostInfoTags :groups="exampleTagGroups" board-key="danbooru" />
    </div>
    <template #caption>
      <div class="tools-legend">
        <div class="tool-desc">
          <TagGlyph name="info" />
          <span><strong>Artist info:</strong> opens the artist’s card with their links and wiki entry.</span>
        </div>
        <div class="tool-desc">
          <TagGlyph name="wiki" />
          <span><strong>Wiki:</strong> peeks at the tag’s meaning without leaving the post.</span>
        </div>
        <div class="tool-desc">
          <TagGlyph name="add" />
          <span><strong>Add:</strong> appends the tag to your current search.</span>
        </div>
        <div class="tool-desc">
          <TagGlyph name="exclude" />
          <span><strong>Exclude:</strong> adds it as a minus tag so matching posts stay out.</span>
        </div>
      </div>
    </template>
  </HelpPreview>
</template>

<style scoped>
.search-slice {
  max-width: 24rem;
  margin-inline: auto;
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.tags-slice {
  max-width: 24rem;
  margin-inline: auto;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
  display: grid;
  gap: var(--space-3);
}

.preview-legend {
  display: grid;
  gap: var(--space-2);
}

.preview-legend strong {
  color: hsl(var(--neutral-light));
  font-weight: 700;
}

.tools-legend {
  display: grid;
  gap: var(--space-2);
}

.tool-desc {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.tool-desc strong {
  color: hsl(var(--neutral-light));
  font-weight: 700;
}

.tool-desc :deep(.tag-glyph) {
  color: hsl(var(--link));
  font-size: 1rem;
}
</style>
