import { tanakaRequest } from '@/modules/tanakaApi'
import { withConfirmation } from '@/modules/confirmIdentity'
import { deviceLabel } from '@/modules/devices'
import { useAuthStore, type AccountSession } from '@/stores/auth'

// Passkeys sign in to the Tanaka account (docs/security.md, step 5). The
// server sends the WebAuthn options as JSON and checks every answer; this
// module only carries them between the server and the browser. The browser
// APIs used here are the native JSON ones (Safari 18.4, Chrome 133, Firefox
// 135). Where they are missing, passkeys are not offered and the password
// stays the way in.

export interface Passkey {
  id: number
  credential: string
  name: string
  prf: boolean
  synced: boolean
  createdAt: string
  lastUsedAt: string | null
}

interface PasskeyList {
  passkeys: Passkey[]
  rpId: string
  userId: string
  csrfToken: string
}

type JSONOptions = Record<string, unknown>

// The JSON helpers and the signal methods are newer than the DOM types here.
interface PasskeyApi {
  parseCreationOptionsFromJSON(options: JSONOptions): PublicKeyCredentialCreationOptions
  parseRequestOptionsFromJSON(options: JSONOptions): PublicKeyCredentialRequestOptions
  getClientCapabilities(): Promise<Record<string, boolean | undefined>>
  signalUnknownCredential?(options: { rpId: string; credentialId: string }): Promise<void>
  signalAllAcceptedCredentials?(options: { rpId: string; userId: string; allAcceptedCredentialIds: string[] }): Promise<void>
}

type JSONCredential = { id: string } & Record<string, unknown>

const passkeysPath = '/account/passkeys'

function api(): PasskeyApi | undefined {
  const candidate = (globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential as Partial<PasskeyApi> | undefined
  if (!candidate?.parseCreationOptionsFromJSON || !candidate.parseRequestOptionsFromJSON || !candidate.getClientCapabilities) return undefined
  return candidate as PasskeyApi
}

function toJSON(credential: Credential | null): JSONCredential {
  return (credential as unknown as { toJSON(): JSONCredential }).toJSON()
}

let capabilities: Promise<Record<string, boolean | undefined>> | undefined

async function capability(name: string) {
  const passkeys = api()
  if (!passkeys) return false
  capabilities ??= passkeys.getClientCapabilities().catch(() => ({}))
  return (await capabilities)[name] === true
}

/** Whether this browser can create passkeys on this device. */
export const canCreatePasskeys = () => capability('passkeyPlatformAuthenticator')
/** Whether this browser can sign in with a passkey at all. */
export const canUsePasskeys = async () => api() !== undefined
/** Whether the browser offers passkeys in a username field's autofill. */
export const canAutofillPasskeys = () => capability('conditionalGet')

/** A browser refusal the person caused (cancelled, timed out, aborted) needs no message. */
export function wasCancelled(reason: unknown) {
  return reason instanceof DOMException && (reason.name === 'NotAllowedError' || reason.name === 'AbortError')
}

function browserProblem(reason: unknown): Error {
  if (reason instanceof DOMException) {
    if (reason.name === 'InvalidStateError') return new Error('This passkey is already on your account.')
    if (reason.name === 'SecurityError') return new Error('Passkeys work only at Tanaka’s own address.')
  }
  return reason instanceof Error ? reason : new Error('The browser could not use the passkey.')
}

/** Tells the passkey provider to forget a passkey the server does not know. */
async function forgetUnknown(rpId: string | undefined, credentialId: string) {
  const passkeys = api()
  if (!rpId || !passkeys?.signalUnknownCredential) return
  await passkeys.signalUnknownCredential({ rpId, credentialId }).catch(() => {})
}

/** Tells the passkey provider which passkeys the account still accepts. */
async function syncAccepted(list: PasskeyList) {
  const passkeys = api()
  if (!passkeys?.signalAllAcceptedCredentials || !list.rpId || !list.userId) return
  await passkeys.signalAllAcceptedCredentials({
    rpId: list.rpId,
    userId: list.userId,
    allAcceptedCredentialIds: list.passkeys.map((passkey) => passkey.credential)
  }).catch(() => {})
}

async function csrf() {
  const auth = useAuthStore()
  await auth.ensureSession()
  if (!auth.csrfToken) await auth.readAccount()
  return auth.csrfToken
}

async function readList(list?: PasskeyList) {
  list ??= await tanakaRequest<PasskeyList>(passkeysPath)
  useAuthStore().$patch({ csrfToken: list.csrfToken })
  return list
}

export async function listPasskeys() {
  const list = await readList()
  void syncAccepted(list)
  return list.passkeys
}

/** The name a new passkey starts with, such as "Safari on iPhone". */
export const defaultPasskeyName = () => deviceLabel(navigator.userAgent)

/**
 * Creates a passkey for the signed-in account. Returns the new list, or
 * undefined when the person cancelled the browser's dialog.
 */
export async function addPasskey(name: string) {
  const passkeys = api()
  if (!passkeys) throw new Error('This browser cannot create passkeys.')
  const auth = useAuthStore()
  const options = await withConfirmation(() =>
    tanakaRequest<{ publicKey: JSONOptions }>(passkeysPath + '/register/options', 'POST', undefined, auth.csrfToken))
  const publicKey = passkeys.parseCreationOptionsFromJSON(options.publicKey)
  let credential: JSONCredential
  try {
    credential = toJSON(await navigator.credentials.create({ publicKey }))
  } catch (reason) {
    if (wasCancelled(reason)) return undefined
    throw browserProblem(reason)
  }
  try {
    return (await readList(await tanakaRequest<PasskeyList>(
      passkeysPath + '/register', 'POST', { credential, name }, auth.csrfToken))).passkeys
  } catch (reason) {
    // The provider kept a passkey the server refused.
    await forgetUnknown(publicKey.rp.id, credential.id)
    throw reason
  }
}

export async function renamePasskey(id: number, name: string) {
  const auth = useAuthStore()
  return (await readList(await withConfirmation(() =>
    tanakaRequest<PasskeyList>(`${passkeysPath}/${id}`, 'PATCH', { name }, auth.csrfToken)))).passkeys
}

export async function removePasskey(id: number) {
  const auth = useAuthStore()
  const list = await readList(await withConfirmation(() =>
    tanakaRequest<PasskeyList>(`${passkeysPath}/${id}`, 'DELETE', undefined, auth.csrfToken)))
  void syncAccepted(list)
  return list.passkeys
}

/**
 * Runs one passkey assertion: asks the server for options, lets the browser
 * sign them and sends the answer back. Returns undefined when the person
 * cancelled. `mediation: 'conditional'` waits for a pick in autofill.
 */
async function assert<T>(
  kind: 'login' | 'confirm',
  body: () => Record<string, unknown>,
  request: { mediation?: CredentialMediationRequirement; signal?: AbortSignal } = {}
): Promise<T | undefined> {
  const passkeys = api()
  if (!passkeys) throw new Error('This browser cannot use passkeys.')
  const token = await csrf()
  const options = await tanakaRequest<{ publicKey: JSONOptions }>(`${passkeysPath}/${kind}/options`, 'POST', undefined, token)
  const publicKey = passkeys.parseRequestOptionsFromJSON(options.publicKey)
  let credential: JSONCredential
  try {
    credential = toJSON(await navigator.credentials.get({ publicKey, ...request }))
  } catch (reason) {
    if (wasCancelled(reason)) return undefined
    throw browserProblem(reason)
  }
  try {
    return await tanakaRequest<T>(`${passkeysPath}/${kind}`, 'POST', { ...body(), credential }, useAuthStore().csrfToken)
  } catch (reason) {
    if ((reason as { status?: number }).status === 404 && kind === 'login') await forgetUnknown(publicKey.rpId, credential.id)
    throw reason
  }
}

/**
 * Signs in with a passkey the person picks. `remember` is read when the
 * passkey is picked, which in autofill can be long after the request began.
 * Board accounts stay locked until the password unlocks them.
 */
export async function signInWithPasskey(remember: () => boolean, request?: { mediation?: CredentialMediationRequirement; signal?: AbortSignal }) {
  const session = await assert<AccountSession>('login', () => ({ remember: remember() }), request)
  if (session) useAuthStore().$patch({ ...session, loaded: true })
  return session !== undefined
}

/** Proves with a passkey that the owner is here, for actions that need a recent proof. */
export async function confirmWithPasskey() {
  return (await assert<{ confirmed: boolean }>('confirm', () => ({})))?.confirmed === true
}
