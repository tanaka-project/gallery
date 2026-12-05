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

const pillIndex = ref(1)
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
    :active="pillIndex"
    class="nav-pill"
  >
    <PillItem :mode="0" style="padding: 0;">
      <img
        src="//placekitten.com/64/64"
        style="border-radius: 999em;"
        @click="pillIndex = 1"
      >
    </PillItem>
    <PillItem :mode="1">
      <div class="core-nav">
        <Icon
          name="home-2"
          @click="pillIndex = 0"
        />
        <Icon
          name="search-normal"
          @click="pillIndex = 2"
        />
      </div>
    </PillItem>
    <PillItem :mode="2">
      <Icon
        name="arrow-left-2"
        @click="pillIndex = 1"
      />
      <input
        id="test"
        type="text"
        name="test"
      >
    </PillItem>
  </PillContainer>
  <Icon name="setting-2" />
</template>

<style scoped>
.nav-pill {
  font-size: 1.5rem;
  position: fixed;
  bottom: 1em;
  inset-inline-start: 50%;
  transform: translateX(-50%);
  touch-action: manipulation;
}

.core-nav {
  color: white;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1em;
}
</style>
