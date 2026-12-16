<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { springEnter } from '@/modules/motion'
import { shownCodes } from '@/modules/recovery'

// Shows new recovery codes once. They cannot be shown again, so the dialog
// stays until the person says they are saved; Escape does not close it.
const dialog = ref<HTMLDialogElement>()
const saved = ref(false)
const copied = ref(false)

watch(shownCodes, async (shown) => {
  if (!shown) return
  saved.value = false
  copied.value = false
  await nextTick()
  if (!dialog.value || dialog.value.open) return
  dialog.value.showModal()
  springEnter(dialog.value, () => {})
})

const text = () => `Tanaka recovery codes\nEach code works once.\n\n${shownCodes.value?.codes.join('\n') ?? ''}\n`

async function copy() {
  await navigator.clipboard.writeText(text())
  copied.value = true
}

function download() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }))
  link.download = 'tanaka-recovery-codes.txt'
  link.click()
  URL.revokeObjectURL(link.href)
}

function done() {
  dialog.value?.close()
  const shown = shownCodes.value
  shownCodes.value = undefined
  shown?.resolve()
}
</script>

<template>
  <dialog ref="dialog" class="recovery-codes glass-rim" aria-labelledby="recovery-codes-title" @cancel.prevent>
    <div v-if="shownCodes" class="stack">
      <h2 id="recovery-codes-title">Save your recovery codes</h2>
      <p>
        If you lose your passkeys, a code signs you in and unlocks your board accounts.
        Each code works once. Tanaka can’t show them again. Don’t share them with anyone. Not even Tanaka!
      </p>
      <ol class="recovery-list">
        <li v-for="code in shownCodes.codes" :key="code"><code>{{ code }}</code></li>
      </ol>
      <div class="recovery-actions">
        <button type="button" class="button button-m" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
        <button type="button" class="button button-m" @click="download">Download</button>
      </div>
      <label class="check">
        <input v-model="saved" type="checkbox">
        I saved these codes
      </label>
      <button type="button" class="button button-primary button-block" :disabled="!saved" @click="done">Done</button>
    </div>
  </dialog>
</template>

<style scoped>
.recovery-codes {
  box-sizing: border-box;
  width: min(26rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  padding: 1.6rem;
  border: 0;
  border-radius: var(--radius-m);
  /* A dialog floats: glass like the other popouts */
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
}

.recovery-codes::backdrop {
  background: hsl(var(--compl-background) / 55%);
  backdrop-filter: blur(6px);
}

.recovery-codes h2 {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.recovery-codes p {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  line-height: 1.45;
}

.recovery-list {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--type-body);
}

.recovery-list code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.02em;
  user-select: all;
}

.recovery-actions {
  display: flex;
  gap: var(--space-2);
}
</style>
