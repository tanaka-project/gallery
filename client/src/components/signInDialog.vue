<script setup lang="ts">
import { inject, nextTick, ref, watch } from 'vue'
import { springEnter } from '@/modules/motion'
import { signInRequest } from '@/modules/signInPrompt'
import { useAuthStore } from '@/stores/auth'
import { Mode, useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'

// Sign-in over the open page: a dialog on a wide screen, the Home sheet (which
// holds the same form) on a phone.
const auth = useAuthStore()
const ui = useUiStore()
const isMobile = inject(isMobileKey)
const dialog = ref<HTMLDialogElement>()
const open = ref(false)

watch(signInRequest, async (request) => {
  if (!request || auth.isLoggedIn) return
  if (isMobile?.value) {
    ui.mode = Mode.Home
    return
  }
  // The account popout, if the request came from it, gives way to the dialog.
  ui.close()
  open.value = true
  await nextTick()
  if (!dialog.value || dialog.value.open) return
  dialog.value.showModal()
  springEnter(dialog.value, () => {})
})

// Leaving the sheet without signing in drops the request and its redirect.
watch(() => ui.mode, (mode) => {
  if (mode !== Mode.Home && isMobile?.value) signInRequest.value = undefined
})

// A click on the backdrop lands on the dialog itself, outside its box. The
// press has to start there too, so a drag out of a field does not close it.
let pressedOutside = false

function outside(event: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (event.target !== dialog.value || !box) return false
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

function backdropClick(event: MouseEvent) {
  if (pressedOutside && outside(event)) close()
  pressedOutside = false
}

function close() {
  dialog.value?.close()
  open.value = false
  signInRequest.value = undefined
}
</script>

<template>
  <dialog ref="dialog" class="sign-in-dialog glass-rim" aria-label="Sign in" @cancel.prevent="close" @close="open = false" @pointerdown="pressedOutside = outside($event)" @click="backdropClick">
    <template v-if="open">
      <Auth embedded focus @done="close" />
      <button type="button" class="button button-quiet button-block sign-in-cancel" @click="close">Cancel</button>
    </template>
  </dialog>
</template>

<style scoped>
.sign-in-dialog {
  box-sizing: border-box;
  width: min(24rem, calc(100vw - 2rem));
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

.sign-in-cancel {
  margin-block-start: var(--space-2);
}

.sign-in-dialog::backdrop {
  background: hsl(var(--compl-background) / 55%);
  backdrop-filter: blur(6px);
}
</style>
