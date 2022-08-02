<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{
  (
    e: 'login',
    event: {
      email: string
      password: string
    }
  ): void
}>()

const email = ref<string>('tanaka@test.moe')
const password = ref<string>('test')
const remember = ref(false)

function signin() {
  if (email.value && password.value) {
    emit('login', { email: email.value, password: password.value })
  }
}
</script>

<template>
  <div class="surface-card p-4 shadow-2 border-round w-full lg:w-6">
    <div class="text-center mb-5">
      <div class="text-900 text-3xl font-medium mb-3">
        Welcome Back
      </div>
      <span class="text-600 font-medium line-height-3">Don't have an account?</span>
      <a class="font-medium no-underline ml-2 text-blue-500 cursor-pointer">Register</a>
    </div>

    <div>
      <label
        for="email1"
        class="block text-900 font-medium mb-2"
      >Email</label>
      <TInputText
        id="email1"
        v-model="email"
        type="text"
        class="w-full mb-3"
      />

      <label
        for="password1"
        class="block text-900 font-medium mb-2"
      >Password</label>
      <TInputText
        id="password1"
        v-model="password"
        type="password"
        class="w-full mb-3"
      />

      <div class="flex align-items-center justify-content-between mb-6">
        <div class="flex align-items-center">
          <TCheckbox
            id="rememberme1"
            v-model="remember"
            :binary="true"
            class="mr-2"
          />
          <label for="rememberme1">Remember me</label>
        </div>
        <a class="font-medium no-underline ml-2 text-blue-500 text-right cursor-pointer">Forgot password?</a>
      </div>

      <TButton
        label="Sign In"
        icon="pi pi-user"
        class="w-full"
        :disabled="!email || !password"
        @click="signin"
      />
    </div>
  </div>
</template>