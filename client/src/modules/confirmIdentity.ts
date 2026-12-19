import { ref } from 'vue'

// The server asks for a recent proof before it signs devices out or changes
// how the account signs in (docs/security-model.md). Such a refusal carries
// `reauthenticate`; the VaultUnlock dialog then asks for the password, which
// also unlocks board accounts, and the work runs again.

export const confirmRequest = ref<{ deleteUser?: number; resolve: (confirmed: boolean) => void }>()

export function requestConfirmation(deleteUser?: number) {
  confirmRequest.value?.resolve(false)
  return new Promise<boolean>((resolve) => {
    confirmRequest.value = { deleteUser, resolve: (confirmed) => { confirmRequest.value = undefined; resolve(confirmed) } }
  })
}

export function needsConfirmation(reason: unknown) {
  return typeof reason === 'object' && reason !== null && (reason as { reauthenticate?: unknown }).reauthenticate === true
}

/** Runs work that needs a recent proof, asking for the password once when the server wants it. */
export async function withConfirmation<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (reason) {
    if (!needsConfirmation(reason) || !await requestConfirmation()) throw reason
    return work()
  }
}
