<script setup lang="ts">
import { useApi } from '@/hooks'
import { reactive, ref } from 'vue'

const loginData = reactive({
  result: {}
})

function handleLogin(credentials: { email: string; password: string }) {
  const result = useApi('/auth/').post({
    request: 'login',
    ...credentials
  })

  loginData.result = result
}

const drawn = ref(false)
setTimeout(() => {
  drawn.value = true
}, 100)
</script>

<template>
  <div>
    <TCheckbox
      v-model="drawn"
      :binary="true"
    />
    <ka
      :drawn="drawn"
      height="150"
    />
    <h1>Tanaka</h1>
    <Auth @login="handleLogin" />
  </div>
</template>
