<script setup lang="ts">
// A temporary, unstyled form for trying every post viewer setting while it is
// open; each change applies at once. Development only: the post page draws it
// under import.meta.env.DEV, and the real settings page replaces it.
import {
  actions, commentaryOpen, commentaryOriginal, factsMode, infoBlocks, infoColumnWidth, infoSide, infoWidth,
  originalFirst, relationsMode, resetPostViewer, stageGlow, tagOrder, tagSearchTools, wheelZoom, zoomDial
} from '@/modules/postViewer'
import { tagCategories } from '@/modules/tagCategories'

function move<T>(list: T[], index: number, by: number): T[] {
  const next = [...list]
  const target = index + by
  if (target < 0 || target >= next.length) return next
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}
const labelOf = (key: string) => tagCategories.find((category) => category.key === key)?.label ?? key
const toggle = (id: string, list: { id: string; visible: boolean }[]) => list.map((item) => item.id === id ? { ...item, visible: !item.visible } : item)
</script>

<template>
  <details class="viewer-settings">
    <summary>Viewer settings (temporary)</summary>
    <form @submit.prevent>
      <fieldset>
        <legend>Layout</legend>
        <label>Column <select v-model="infoSide"><option value="right">right</option><option value="left">left</option><option value="below">below</option></select></label>
        <label>Width {{ Math.round(infoColumnWidth) }} rem <input v-model.number="infoColumnWidth" type="range" :min="infoWidth.min" :max="infoWidth.max" step="1"></label>
        <label>Wheel <select v-model="wheelZoom"><option value="auto">auto</option><option value="on">zooms</option><option value="off">scrolls</option></select></label>
      </fieldset>

      <fieldset>
        <legend>Blocks</legend>
        <div v-for="(block, index) in infoBlocks" :key="block.id">
          <label><input type="checkbox" :checked="block.visible" @change="infoBlocks = toggle(block.id, infoBlocks) as typeof infoBlocks"> {{ block.id }}</label>
          <button type="button" @click="infoBlocks = move(infoBlocks, index, -1)">↑</button>
          <button type="button" @click="infoBlocks = move(infoBlocks, index, 1)">↓</button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Actions</legend>
        <div v-for="(action, index) in actions" :key="action.id">
          <label><input type="checkbox" :checked="action.visible" @change="actions = toggle(action.id, actions) as typeof actions"> {{ action.id }}</label>
          <button type="button" @click="actions = move(actions, index, -1)">↑</button>
          <button type="button" @click="actions = move(actions, index, 1)">↓</button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Information</legend>
        <label>Facts <select v-model="factsMode"><option value="collapsed">collapsed</option><option value="always">always visible</option></select></label>
        <label><input v-model="commentaryOriginal" type="checkbox"> commentary: original first</label>
        <label><input v-model="commentaryOpen" type="checkbox"> commentary: open</label>
      </fieldset>

      <fieldset>
        <legend>Related posts</legend>
        <label>View <select v-model="relationsMode"><option value="graph">graph</option><option value="compact">compact</option></select></label>
      </fieldset>

      <fieldset>
        <legend>Tags</legend>
        <div v-for="(key, index) in tagOrder" :key="key">
          {{ labelOf(key) }}
          <button type="button" @click="tagOrder = move(tagOrder, index, -1)">↑</button>
          <button type="button" @click="tagOrder = move(tagOrder, index, 1)">↓</button>
        </div>
        <label><input v-model="tagSearchTools" type="checkbox"> + / − buttons</label>
      </fieldset>

      <fieldset>
        <legend>Stage</legend>
        <label><input v-model="zoomDial" type="checkbox"> zoom dial</label>
        <label><input v-model="originalFirst" type="checkbox"> original first</label>
        <label><input v-model="stageGlow" type="checkbox"> glow</label>
      </fieldset>

      <button type="button" @click="resetPostViewer()">Reset all</button>
    </form>
  </details>
</template>

<style scoped>
.viewer-settings {
  position: fixed;
  z-index: 3000;
  top: 0.25rem;
  left: 50%;
  transform: translateX(-50%);
  max-height: 88svh;
  overflow: auto;
  padding: 0.25rem 0.5rem;
  border: 1px solid #888;
  background: #000d;
  color: #fff;
  font: 12px/1.4 system-ui, sans-serif;
}
.viewer-settings summary { cursor: pointer; }
.viewer-settings form { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.5rem; width: min(52rem, 92vw); margin-top: 0.4rem; }
.viewer-settings fieldset { display: grid; gap: 0.15rem; align-content: start; margin: 0; padding: 0.3rem 0.5rem; border: 1px solid #666; }
.viewer-settings label { display: block; }
.viewer-settings button, .viewer-settings select { font: inherit; }
</style>
