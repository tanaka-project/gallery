<route>
name: authsink
meta:
  title: AuthSink
  requiresAuth: true
</route>

<script setup lang="ts">
import { useGet, usePost } from '@/hooks/fetch'

async function testGetAPI() {
  const apiresult = await useGet('/api/', {
    request: 'test'
  })
  console.log(apiresult.data.value)
}

async function testGetAuthAPI() {
  const apiresult = await useGet('/api/', {
    request: 'test-auth'
  })
  console.log(apiresult.data.value)
}
async function testPostAPI() {
  const apiresult = await usePost('/api/', {
    request: 'test'
  })
  console.log(apiresult.data.value)
}

async function testPostAuthAPI() {
  const apiresult = await usePost('/api/', {
    request: 'test-auth',
    neco: 'testik',
    jeste_neco: 'fff'
  })
  console.log(apiresult.data.value)
}

console.log('FUCK')
</script>

<template>
  <div>
    <h1>AUTHSINK</h1>
    <TButton
      class="mr-1"
      @click="testGetAPI"
    >
      test GET API
    </TButton>
    <TButton
      class="mr-1"
      @click="testGetAuthAPI"
    >
      test GET auth API
    </TButton>
    <TButton
      class="mr-1"
      @click="testPostAPI"
    >
      test POST API
    </TButton>
    <TButton @click="testPostAuthAPI">
      test POST auth API
    </TButton>
  </div>
</template>
