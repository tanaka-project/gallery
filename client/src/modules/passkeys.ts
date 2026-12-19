import { tanakaRequest } from '@/modules/tanakaApi'
import { withConfirmation } from '@/modules/confirmIdentity'
import { deviceLabel } from '@/modules/devices'
import { useAuthStore, type AccountSession } from '@/stores/auth'
import { addPasskeyWrap, canAddWrap, prfInput, requestUnlock, startVault, unlockVaultWithPasskey, vaultState } from '@/modules/vault'
import { createRecoveryCodes, recoveredAccount } from '@/modules/recovery'

// Passkeys sign in to the Tanaka account (docs/security-model.md, "Passkeys"). The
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
  unlocks: boolean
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

// Every ceremony asks the passkey for its PRF output, which opens the board
// vault. That output is a key: it stays in the browser. The server never asks
// for PRF at sign-in, and the output is taken out of what it receives; at
// registration it gets only whether PRF is available.
function askForPrf<T extends { extensions?: AuthenticationExtensionsClientInputs }>(options: T) {
  options.extensions = { ...options.extensions, prf: { eval: { first: prfInput } } } as AuthenticationExtensionsClientInputs
  return options
}

function read(credential: Credential | null) {
  const passkey = credential as unknown as {
    toJSON(): JSONCredential
    getClientExtensionResults(): { prf?: { results?: { first?: BufferSource } } }
  }
  const output = passkey.getClientExtensionResults().prf?.results?.first
  const json = passkey.toJSON()
  const results = json.clientExtensionResults as { prf?: { enabled?: boolean } } | undefined
  if (results?.prf) {
    if (results.prf.enabled === undefined) delete results.prf
    else results.prf = { enabled: results.prf.enabled }
  }
  return { json, output }
}

let capabilities: Promise<Record<string, boolean | undefined>> | undefined

async function capability(name: string) {
  const passkeys = api()
  if (!passkeys) return false
  capabilities ??= passkeys.getClientCapabilities().catch(() => ({}))
  return (await capabilities)[name] === true
}

/**
 * After a sign-in with a saved password, the password manager may add a
 * passkey on its own, without a dialog, where the browser supports it
 * (conditional creation). Only for an account without passkeys; any
 * failure is silent, as nobody asked.
 */
export async function upgradeToPasskey() {
  if (!await capability('conditionalCreate')) return
  const existing = await listPasskeys().catch(() => undefined)
  if (!existing || existing.length) return
  await addPasskey(defaultPasskeyName(), true).catch(() => undefined)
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

/** The browser refused passkeys for this address (an IP address, a foreign host); retrying cannot help. */
export const unusableHere = (reason: unknown) => (reason as { unusableHere?: boolean } | undefined)?.unusableHere === true

function browserProblem(reason: unknown): Error {
  if (reason instanceof DOMException) {
    if (reason.name === 'InvalidStateError') return new Error('This passkey is already on your account.')
    if (reason.name === 'SecurityError') return Object.assign(new Error('Passkeys work only at Tanaka’s own address.'), { unusableHere: true })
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
export async function addPasskey(name: string, conditional = false) {
  const passkeys = api()
  if (!passkeys) throw new Error('This browser cannot create passkeys.')
  const auth = useAuthStore()
  const request = () => tanakaRequest<{ publicKey: JSONOptions }>(passkeysPath + '/register/options', 'POST', undefined, auth.csrfToken)
  // A conditional creation follows a sign-in, so the proof is fresh; it never asks.
  const options = conditional ? await request() : await withConfirmation(request)
  const publicKey = askForPrf(passkeys.parseCreationOptionsFromJSON(options.publicKey))
  let created: ReturnType<typeof read>
  try {
    created = read(await navigator.credentials.create(
      conditional ? { publicKey, mediation: 'conditional' } as CredentialCreationOptions : { publicKey }))
  } catch (reason) {
    if (wasCancelled(reason)) return undefined
    throw browserProblem(reason)
  }
  const credential = created.json
  let list: PasskeyList
  try {
    list = await readList(await tanakaRequest<PasskeyList>(
      passkeysPath + '/register', 'POST', { credential, name }, auth.csrfToken))
  } catch (reason) {
    // The provider kept a passkey the server refused.
    await forgetUnknown(publicKey.rp.id, credential.id)
    throw reason
  }
  // Some providers derive the key already at creation. With the vault
  // unlocked moments ago, the new passkey opens it from now on.
  const user = auth.user?.id
  if (created.output && user !== undefined && canAddWrap(user)) {
    try {
      await addPasskeyWrap(user, credential.id, created.output, auth.csrfToken)
      list = await readList()
    } catch {
      // The passkey works for sign-in; the vault can be added from its row.
    }
  }
  recoveredAccount.value = false
  return list.passkeys
}

/**
 * Creates an account with a passkey and a name alone. The account gets a
 * board vault at once, which the passkey opens when it can derive keys, and
 * ten recovery codes, shown before this returns. Returns false when the
 * person cancelled the browser's dialog.
 */
export async function signUpWithPasskey(name: string, remember: boolean) {
  const passkeys = api()
  if (!passkeys) throw new Error('This browser cannot create passkeys.')
  const token = await csrf()
  const options = await tanakaRequest<{ publicKey: JSONOptions }>(passkeysPath + '/signup/options', 'POST', { name }, token)
  const publicKey = askForPrf(passkeys.parseCreationOptionsFromJSON(options.publicKey))
  let created: ReturnType<typeof read>
  try {
    created = read(await navigator.credentials.create({ publicKey }))
  } catch (reason) {
    if (wasCancelled(reason)) return false
    throw browserProblem(reason)
  }
  const auth = useAuthStore()
  let session: AccountSession
  try {
    session = await tanakaRequest<AccountSession>(passkeysPath + '/signup', 'POST',
      { credential: created.json, name: defaultPasskeyName(), remember }, auth.csrfToken)
  } catch (reason) {
    await forgetUnknown(publicKey.rp.id, created.json.id)
    throw reason
  }
  auth.$patch({ ...session, loaded: true })
  const user = session.user!.id
  await startVault(user)
  if (created.output) await addPasskeyWrap(user, created.json.id, created.output, auth.csrfToken).catch(() => {})
  await createRecoveryCodes()
  return true
}

/**
 * Lets one of the account's passkeys open board accounts. It needs the vault
 * key unlocked moments ago, so it may ask to unlock first; then the person
 * picks the passkey.
 */
export async function usePasskeyForVault() {
  const auth = useAuthStore()
  const user = auth.user?.id
  if (user === undefined) throw new Error('Sign in first.')
  if (!canAddWrap(user) && !await requestUnlock(true)) return undefined
  const done = await assert<{ confirmed: boolean }>('confirm', () => ({}))
  if (!done) return undefined
  if (!done.output) throw new Error('This passkey cannot unlock board accounts. Use the password instead.')
  await addPasskeyWrap(user, done.credential, done.output, auth.csrfToken)
  return (await readList()).passkeys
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
): Promise<{ result: T; credential: string; output?: BufferSource } | undefined> {
  const selection = await pickAssertion(kind, request)
  if (!selection) return undefined
  const { publicKey, picked } = selection
  const credential = picked.json
  try {
    const result = await tanakaRequest<T>(`${passkeysPath}/${kind}`, 'POST', { ...body(), credential }, useAuthStore().csrfToken)
    return { result, credential: credential.id, output: picked.output }
  } catch (reason) {
    if ((reason as { status?: number }).status === 404 && kind === 'login') await forgetUnknown(publicKey.rpId, credential.id)
    throw reason
  }
}

async function pickAssertion(
  kind: 'login' | 'confirm' | 'delete',
  request: { mediation?: CredentialMediationRequirement; signal?: AbortSignal } = {}
) {
  const passkeys = api()
  if (!passkeys) throw new Error('This browser cannot use passkeys.')
  const token = await csrf()
  if (request.signal?.aborted) return undefined
  const options = await tanakaRequest<{ publicKey: JSONOptions }>(`${passkeysPath}/${kind}/options`, 'POST', undefined, token)
  const publicKey = askForPrf(passkeys.parseRequestOptionsFromJSON(options.publicKey))
  let picked: ReturnType<typeof read>
  try {
    picked = read(await navigator.credentials.get({ publicKey, ...request }))
  } catch (reason) {
    if (wasCancelled(reason)) return undefined
    throw browserProblem(reason)
  }
  return { publicKey, picked }
}

export async function deletionCredential() {
  const selection = await pickAssertion('delete')
  return selection?.picked.json
}

/** Opens the vault with a passkey's PRF output, when that passkey has a wrap. */
async function openVault(credential: string, output?: BufferSource) {
  const user = useAuthStore().user?.id
  if (!output || user === undefined) return false
  return unlockVaultWithPasskey(user, credential, output).catch(() => false)
}

/**
 * Signs in with a passkey the person picks. `remember` is read when the
 * passkey is picked, which in autofill can be long after the request began.
 * A passkey that has a vault wrap opens board accounts as well.
 */
export async function signInWithPasskey(remember: () => boolean, request?: { mediation?: CredentialMediationRequirement; signal?: AbortSignal }) {
  const done = await assert<AccountSession>('login', () => ({ remember: remember() }), request)
  if (!done) return false
  useAuthStore().$patch({ ...done.result, loaded: true })
  await openVault(done.credential, done.output)
  return true
}

/**
 * Proves with a passkey that the owner is here, for actions that need a
 * recent proof. It opens a locked vault too when the passkey can.
 */
export async function confirmWithPasskey() {
  const done = await assert<{ confirmed: boolean }>('confirm', () => ({}))
  if (!done?.result.confirmed) return false
  if (vaultState.value === 'locked' || !canAddWrap(useAuthStore().user?.id ?? -1)) await openVault(done.credential, done.output)
  return true
}

/** Unlocks board accounts with a passkey; false when it cannot open them. */
export async function unlockWithPasskey() {
  const done = await assert<{ confirmed: boolean }>('confirm', () => ({}))
  if (!done) return undefined
  return openVault(done.credential, done.output)
}
