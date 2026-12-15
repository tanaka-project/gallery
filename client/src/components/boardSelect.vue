<script setup lang="ts">
import { useId } from 'vue'
import { useRouter } from 'vue-router'

defineProps<{ choices: { key: string; label: string }[] }>()
const selected = defineModel<string>({ required: true })
const emit = defineEmits<{ manage: [] }>()
const fieldId = useId()
const router = useRouter()
const manageBoards = '__manage'
function chooseBoard(event: Event) {
  const select = event.target as HTMLSelectElement
  if (select.value === manageBoards) {
    select.value = selected.value
    void router.push({ name: 'profile/preference', hash: '#boards' })
    emit('manage')
    return
  }
  selected.value = select.value
}
</script>

<template>
  <div class="board-select">
    <label :for="`${fieldId}-board`" class="visually-hidden">Board</label>
    <span class="trigger select">
      <select :id="`${fieldId}-board`" :value="selected" @change="chooseBoard">
        <option v-if="!choices.some(item => item.key === selected)" value="" disabled>Choose a board</option>
        <option v-for="choice in choices" :key="choice.key" :value="choice.key">{{ choice.label }}</option>
        <option disabled>──────────</option>
        <option :value="manageBoards">Manage boards…</option>
      </select>
      <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </span>
  </div>
</template>

<style scoped>
.board-select {
  position: relative;
  display: flex;
  justify-content: center;
}

/* The board select is the core select (a trigger), at least wide enough for a
   board's name. */
.board-select .select {
  min-width: 11rem;
  max-width: 100%;
}

.board-select option {
  background: hsl(var(--surface-raised));
  color: hsl(var(--neutral-light));
}

.tag-search-panel > .board-select .select, .pool-search > .board-select .select { flex: 1; }
</style>
