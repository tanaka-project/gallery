<script setup lang="ts">
import TagGlyph from '@/components/tagGlyph.vue'

// Visual diagrams for the Search & discovery section:
// 1. Search anatomy (how human-typed tags, exclusions, criteria and sort fit together)
// 2. Tag row tools (what each small icon beside a tag does)
defineProps<{ kind: 'anatomy' | 'tag-tools' }>()
</script>

<template>
  <figure v-if="kind === 'anatomy'" class="help-visual card" aria-label="Example search split into tags, exclusions, criteria and sort">
    <div class="anatomy-bar" aria-hidden="true">
      <div class="anatomy-pill">
        <span class="anatomy-token token-tag">blue hair</span>
        <span class="anatomy-token token-exclude">−animated</span>
        <span class="anatomy-token token-criterion">Width ≥ 1920 px</span>
        <span class="anatomy-token token-sort">Order: Score</span>
      </div>
    </div>
    <figcaption class="anatomy-legend">
      <div class="legend-item">
        <span class="legend-dot dot-tag" aria-hidden="true" />
        <div>
          <strong>Tag with spaces</strong>
          <span>Sent to the board as <code>blue_hair</code>.</span>
        </div>
      </div>
      <div class="legend-item">
        <span class="legend-dot dot-exclude" aria-hidden="true" />
        <div>
          <strong>Excluded tag</strong>
          <span>Prefix with <code>-</code> or tap exclude.</span>
        </div>
      </div>
      <div class="legend-item">
        <span class="legend-dot dot-criterion" aria-hidden="true" />
        <div>
          <strong>Criteria</strong>
          <span>Size, score, file type and age live in their own panel.</span>
        </div>
      </div>
      <div class="legend-item">
        <span class="legend-dot dot-sort" aria-hidden="true" />
        <div>
          <strong>Sorting</strong>
          <span>Translated to each board’s syntax automatically.</span>
        </div>
      </div>
    </figcaption>
  </figure>

  <figure v-else class="help-visual card" aria-label="Tag row actions">
    <div class="tag-sample" aria-hidden="true">
      <span class="tag-sample-name">blue hair</span>
      <span class="tag-sample-tools">
        <span class="tag-tool-badge"><TagGlyph name="add" /></span>
        <span class="tag-tool-badge"><TagGlyph name="exclude" /></span>
        <span class="tag-tool-badge"><TagGlyph name="wiki" /></span>
        <span class="tag-tool-badge"><TagGlyph name="search" /></span>
      </span>
    </div>
    <figcaption class="tools-legend">
      <div class="tool-desc">
        <TagGlyph name="add" />
        <span><strong>Add</strong> — append this tag to your current search.</span>
      </div>
      <div class="tool-desc">
        <TagGlyph name="exclude" />
        <span><strong>Exclude</strong> — add it as a minus tag so matching posts stay out.</span>
      </div>
      <div class="tool-desc">
        <TagGlyph name="wiki" />
        <span><strong>Wiki / info</strong> — peek at the tag’s wiki card without leaving the post.</span>
      </div>
      <div class="tool-desc">
        <TagGlyph name="search" />
        <span><strong>Search</strong> — start a fresh search for just this tag.</span>
      </div>
    </figcaption>
  </figure>
</template>

<style scoped>
.help-visual {
  margin: 0;
  display: grid;
  gap: var(--space-4);
}

.anatomy-bar {
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.anatomy-pill {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.anatomy-token {
  display: inline-flex;
  align-items: center;
  min-height: var(--size-s);
  padding: 0 var(--inset-s);
  border-radius: 999px;
  font-size: var(--type-control-m);
  font-weight: 700;
  background: var(--fill-tonal);
  color: hsl(var(--neutral-light));
}

.token-tag {
  color: hsl(var(--aer));
}

.token-exclude {
  color: hsl(var(--danger));
}

.token-criterion {
  color: hsl(var(--lux));
}

.token-sort {
  color: hsl(var(--link));
}

.anatomy-legend {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--space-3);
}

.legend-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}

.legend-item strong {
  display: block;
  color: hsl(var(--neutral-light));
  font-weight: 700;
}

.legend-dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 999px;
  margin-top: 0.35rem;
  flex: none;
}

.dot-tag { background: hsl(var(--aer)); }
.dot-exclude { background: hsl(var(--danger)); }
.dot-criterion { background: hsl(var(--lux)); }
.dot-sort { background: hsl(var(--link)); }

.tag-sample {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.tag-sample-name {
  font-size: var(--type-control-l);
  font-weight: 700;
  color: hsl(var(--link));
}

.tag-sample-tools {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.tag-tool-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--size-s);
  height: var(--size-s);
  border-radius: 999px;
  background: var(--fill-tonal);
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-m);
}

.tools-legend {
  display: grid;
  gap: var(--space-2);
}

.tool-desc {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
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
