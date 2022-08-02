<script setup lang="ts">
import { useFetch } from '@vueuse/core'

const { isFetching, error, data } = useFetch('http://kaya.moe:3069/api/test')
console.log('FUCK')
</script>

<template>
  <div>
    <h1>Kayas's Kitchin Sink2</h1>
    <p>
      SINK
      {{ isFetching }}
      {{ error }}
      {{ data }}
    </p>
  </div>
</template>
