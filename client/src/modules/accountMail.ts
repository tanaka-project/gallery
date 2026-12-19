import { tanakaRequest } from '@/modules/tanakaApi'
import { withConfirmation } from '@/modules/confirmIdentity'
import { recoveredAccount } from '@/modules/recovery'
import { useAuthStore, type AccountSession } from '@/stores/auth'

// The account's email (docs/security-model.md, "Email"). A verified address gets
// the account back with a link and hears about changes to how it signs in.
// Links from mails open /account/verify and /account/recover, which post the
// token from the URL's fragment, so the token never reaches a server log.

const accountPath = '/account'

async function csrf() {
  const auth = useAuthStore()
  await auth.ensureSession()
  if (!auth.csrfToken) await auth.readAccount()
  return auth.csrfToken
}

function signedIn(session: AccountSession) {
  useAuthStore().$patch({ ...session, loaded: true })
}

export async function sendVerification() {
  await tanakaRequest(accountPath + '/email/verification', 'POST', {}, await csrf())
}

/** Verifies the email a link was sent to; this browser need not be signed in. */
export async function verifyEmail(token: string) {
  const result = await tanakaRequest<Partial<AccountSession>>(accountPath + '/email/verify', 'POST', { token }, await csrf())
  if (result.user) signedIn(result as AccountSession)
}

export async function changeEmail(email: string) {
  const token = await csrf()
  signedIn(await withConfirmation(() => tanakaRequest<AccountSession>(accountPath + '/email', 'PUT', { email }, token)))
}

export async function removeEmail() {
  const token = await csrf()
  signedIn(await withConfirmation(() => tanakaRequest<AccountSession>(accountPath + '/email', 'DELETE', undefined, token)))
}

/** Asks for a link; the answer is the same whether or not an account has the address. */
export async function sendRecoveryLink(email: string) {
  await tanakaRequest(accountPath + '/recovery/email', 'POST', { email }, await csrf())
}

export async function checkRecoveryLink(token: string) {
  return tanakaRequest<{ name: string; hasPassword: boolean }>(accountPath + '/recovery/email/check', 'POST', { token }, await csrf())
}

/** Spends the link: a new password if the account has one, then signs in here and out everywhere else. */
export async function completeRecovery(token: string, password?: string) {
  signedIn(await tanakaRequest<AccountSession>(accountPath + '/recovery/email/complete', 'POST', { token, password }, await csrf()))
  recoveredAccount.value = true
}

export async function checkEmailRevert(token: string) {
  return tanakaRequest<{ name: string; email: string }>(accountPath + '/email/revert/check', 'POST', { token }, await csrf())
}

/** "This was not me": puts the old address back, signs in here and out everywhere else. */
export async function revertEmail(token: string) {
  signedIn(await tanakaRequest<AccountSession>(accountPath + '/email/revert', 'POST', { token }, await csrf()))
  recoveredAccount.value = true
}

/** Makes the account a registration link was sent for, and signs it in here. */
export async function completeRegistration(token: string) {
  signedIn(await tanakaRequest<AccountSession>(accountPath + '/register/complete', 'POST', { token }, await csrf()))
}
