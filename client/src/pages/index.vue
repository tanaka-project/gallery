<script setup lang="ts">
import { useApi } from '@/hooks'
import { reactive } from 'vue'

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
</script>

<template>
  <div>
    <h1>Tanaka</h1>
    <TButton>
      NAKATA
    </TButton>
    <Auth @login="handleLogin" />
    {{ error }}
  </div>
</template>
