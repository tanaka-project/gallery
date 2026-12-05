<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ register?: boolean }>()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const name = ref('')
const email = ref('')
const password = ref('')
const remember = ref(false)
const pending = ref(false)
const error = ref('')

async function submit() {
  pending.value = true
  error.value = ''
  try {
    const credentials = { email: email.value, password: password.value, remember: remember.value }
    if (props.register) await auth.register(name.value, credentials)
    else await auth.login(credentials)
    const redirect = route.query.redirect
    const localPath = typeof redirect === 'string' && /^\/[a-z0-9]/i.test(redirect)
    await router.replace(localPath ? redirect : { name: 'profile' })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not sign in.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <form class="surface-card p-4 shadow-2 border-round w-full lg:w-6" @submit.prevent="submit">
    <div class="text-center mb-5">
      <h1 class="text-900 text-3xl font-medium mb-3">
        {{ register ? 'Create a Tanaka account' : 'Sign in to Tanaka' }}
      </h1>
      <RouterLink
        class="font-medium ml-2 text-blue-500"
        :to="{ name: register ? 'signin' : 'signup', query: route.query }"
      >
        {{ register ? 'Sign in' : 'Create an account' }}
      </RouterLink>
    </div>

    <label v-if="register" class="block text-900 font-medium mb-2">
      Name
      <TInputText v-model="name" required maxlength="100" autocomplete="name" class="w-full mb-3" />
    </label>

    <label class="block text-900 font-medium mb-2">
      Email
      <TInputText
        v-model="email"
        type="email"
        required
        maxlength="254"
        autocomplete="username"
        class="w-full mb-3"
      />
    </label>

    <label class="block text-900 font-medium mb-2">
      Password
      <TInputText
        v-model="password"
        type="password"
        required
        :minlength="register ? 12 : undefined"
        :autocomplete="register ? 'new-password' : 'current-password'"
        class="w-full mb-3"
      />
    </label>

    <label v-if="!register" class="block mb-3">
      <input v-model="remember" type="checkbox">
      Remember me
    </label>

    <p v-if="error" role="alert">{{ error }}</p>
    <TButton
      :label="register ? 'Create account' : 'Sign in'"
      type="submit"
      icon="pi pi-user"
      class="w-full"
      :disabled="pending"
    />
  </form>
</template>
