<route>
name: realtrash
meta:
  title: Trash
</route>

<script setup lang="ts">
import { ref } from 'vue'

const drawn = ref(false)
setTimeout(() => {
  drawn.value = true
}, 100)
</script>

<template>
  <TCheckbox
    v-model="drawn"
    :binary="true"
  />
  <ka
    :drawn="drawn"
    height="150"
  />
</template>