import { ref } from 'vue'
import { tanakaRequest } from '@/modules/tanakaApi'
import { withConfirmation } from '@/modules/confirmIdentity'
import { makeRecoveryCodes, parseCode, readyToWrap, recoveryProof, unlockVaultWithRecovery } from '@/modules/vault'
import { useAuthStore, type User } from '@/stores/auth'

// Recovery codes (docs/security-model.md, "Recovery codes") get an account back without its
// passkeys, and each also opens the board vault. They are made here, shown
// once, and the server keeps only what checks them.

const codesPath = '/account/recovery-codes'

/** Codes to show once, in the RecoveryCodes dialog. */
export const shownCodes = ref<{ codes: string[]; resolve: () => void }>()
/** Set after a recovery sign-in, until a new passkey is added. */
export const recoveredAccount = ref(false)

export async function remainingCodes() {
  return (await tanakaRequest<{ remaining: number }>(codesPath)).remaining
}

/**
 * Makes ten new codes, which end the old ones, and shows them. Returns the
 * count left (10), or undefined when the vault could not be opened.
 */
export async function createRecoveryCodes() {
  const auth = useAuthStore()
  const user = auth.user
  if (!user) throw new Error('Sign in first.')
  if (!await readyToWrap(user.id, user.hasPassword)) return undefined
  const { codes, stored } = await makeRecoveryCodes(user.id)
  const { remaining } = await withConfirmation(() =>
    tanakaRequest<{ remaining: number }>(codesPath, 'POST', { codes: stored }, auth.csrfToken))
  await new Promise<void>((resolve) => { shownCodes.value = { codes, resolve } })
  return remaining
}

/**
 * Signs in with a code: the account it names, its other devices signed out,
 * and the vault opened with the code's wrap.
 */
export async function signInWithRecoveryCode(typed: string) {
  const code = parseCode(typed)
  if (!code) throw new Error('A recovery code has 26 letters and digits.')
  const auth = useAuthStore()
  await auth.ensureSession()
  if (!auth.csrfToken) await auth.readAccount()
  const result = await tanakaRequest<{ user: User; csrfToken: string; wrapped: string | null; remaining: number }>(
    '/account/recovery/login', 'POST', { proof: await recoveryProof(code) }, auth.csrfToken)
  auth.$patch({ user: result.user, csrfToken: result.csrfToken, loaded: true })
  if (result.wrapped) await unlockVaultWithRecovery(result.user.id, code, result.wrapped).catch(() => false)
  recoveredAccount.value = true
  return result.remaining
}
