import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { clearServiceSecrets } from '@/modules/reverseSearch'

export function useSignOut() {
  const auth = useAuthStore()
  const uiState = useUiStore()
  const router = useRouter()
  const pending = ref(false)
  const error = ref('')

  async function signOut() {
    pending.value = true
    error.value = ''
    try {
      await auth.logout()
      clearServiceSecrets()
      uiState.close()
      const route = router.currentRoute.value
      if (route.matched.some((record) => record.meta.requiresAuth)) await router.replace({ name: 'posts' })
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : 'Could not sign out.'
    } finally {
      pending.value = false
    }
  }

  return { pending, error, signOut }
}
