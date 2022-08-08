<route>
name: realtrash
meta:
  title: Trash
</route>

<script setup lang="ts">
import { ref } from 'vue'

const drawn = ref(false)
const reverse = ref(false)
setTimeout(() => {
  drawn.value = true
}, 100)
</script>

<template>
  <TCheckbox
    v-model="drawn"
    :binary="true"
  />
  <TCheckbox
    v-model="reverse"
    :binary="true"
  />
  <ka
    :drawn="drawn"
    :reverse="reverse"
    height="150"
  />
  <PillContainer
    :active="2"
    style="margin: auto;"
  >
    <PillItem style="padding: 0;">
      <img
        src="//placekitten.com/60/60"
        style="border-radius: 999em;"
      >
    </PillItem>
    <PillItem>THICCCCCCCCCCCCCCCCCCCCCCCC</PillItem>
    <PillItem>
      <input
        id="test"
        type="text"
        name="test"
      >
    </PillItem>
  </PillContainer>
</template>