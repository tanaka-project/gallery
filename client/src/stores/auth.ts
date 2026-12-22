import { defineStore } from 'pinia'
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { lockVault, unlockVault } from '@/modules/vault'
import { dbDelete, dbGet, dbPut, stores } from '@/modules/offlineDb'
import { offlineStatus } from '@/modules/offlineStatus'
import { withConfirmation } from '@/modules/confirmIdentity'
import type { Eyes, Point } from '@/modules/nakata'
import type { Credentials } from '@/types/common'

export interface UserAvatar {
  geometry?: { status: 'unsupported'; model: string }
    | { status: 'fitted'; model: string; eyes: Eyes; points: Point[]; peaks: number[] }
    | null
  url: string
  board: string
  postId: number
  cropX: number
  cropY: number
  cropSize: number
}

export interface AvatarCrop {
  x: number
  y: number
  size: number
}

export interface User {
  id: number
  name: string
  /** Null for an account made with a passkey alone. */
  email: string | null
  hasPassword: boolean
  /** Whether a link sent to the email was opened; only then can it get the account back. */
  emailVerified: boolean
  avatar: UserAvatar | null
}

export interface AccountSession {
  user: User | null
  csrfToken: string
}

const accountPath = '/account'
const identityKey = 'identity'
let loadingSession: Promise<void> | undefined

// Cache the id, name and avatar metadata (including geometry) for offline
// navigation. The session and CSRF token are read afresh from the server.
async function saveIdentity(user: User | null) {
  if (!user) return dbDelete(stores.settings, identityKey).catch(() => {})
  await dbPut(stores.settings, { key: identityKey, id: user.id, name: user.name, avatar: user.avatar ?? null }).catch(() => {})
}

async function loadIdentity(): Promise<User | null> {
  const row = await dbGet<{ id: number; name: string; avatar?: UserAvatar | null }>(stores.settings, identityKey).catch(() => undefined)
  return row ? { id: row.id, name: row.name, email: null, hasPassword: true, emailVerified: false, avatar: row.avatar ?? null } : null
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as User | null,
    csrfToken: '',
    loaded: false
  }),
  getters: {
    isLoggedIn: (state) => state.user !== null,
    username: (state) => state.user?.name ?? ''
  },
  actions: {
    async readAccount() {
      try {
        const session = await tanakaRequest<AccountSession>(accountPath)
        // The session ended without signing out here (it expired, or another
        // device signed this one out): this device stops holding the vault key.
        const previous = this.user?.id ?? (await loadIdentity())?.id
        if (previous !== undefined && previous !== session.user?.id) await lockVault(previous)
        this.$patch({ ...session, loaded: true })
        offlineStatus.sessionCached = false
        await saveIdentity(session.user)
      } catch (reason) {
        // Offline or unreachable: keep or restore the account signed in here.
        // The session is read again before any write is sent.
        if (isNetworkFailure(reason)) {
          if (this.user && offlineStatus.sessionCached) return
          const cached = !this.loaded ? await loadIdentity() : null
          if (cached) {
            this.$patch({ user: cached, csrfToken: '', loaded: true })
            offlineStatus.sessionCached = true
            return
          }
        }
        throw reason
      }
    },
    ensureSession() {
      if (this.loaded) return Promise.resolve()
      loadingSession ??= (async () => {
        // Hydrate the cached identity from IndexedDB immediately so navigation
        // never waits on a network round-trip, then revalidate in the background.
        const cached = await loadIdentity()
        if (cached) {
          this.$patch({ user: cached, csrfToken: '', loaded: true })
          offlineStatus.sessionCached = true
          if (offlineStatus.online) void this.readAccount().catch(() => {})
          return
        }
        if (!offlineStatus.online) {
          this.loaded = true
          return
        }
        await this.readAccount().catch(() => {})
      })().finally(() => {
        loadingSession = undefined
      })
      return loadingSession
    },
    async login(credentials: Credentials) {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      const session = await tanakaRequest<AccountSession>(accountPath + '/login', 'POST', credentials, this.csrfToken)
      this.$patch({ ...session, loaded: true })
      await this.openVault(credentials.password)
    },
    /**
     * Starts a registration: the server mails a link that makes the account.
     * The answer is the same when the address already has one.
     */
    async register(name: string, credentials: Credentials) {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      await tanakaRequest(accountPath + '/register', 'POST', { name, ...credentials }, this.csrfToken)
    },
    /** Unlocks board accounts with a password the server has just accepted. */
    async openVault(password: string) {
      if (!this.user) return
      // Board accounts stay locked if this fails; Preferences offers to retry.
      await unlockVault(this.user.id, password, this.csrfToken).catch(() => {})
    },
    /**
     * Proves to the server that the owner is here, for actions that need a
     * recent proof. The same password unlocks board accounts when it can.
     */
    async confirmIdentity(password: string) {
      if (!this.user) throw new Error('Sign in first.')
      await tanakaRequest(accountPath + '/confirm-password', 'POST', { password }, this.csrfToken)
      await unlockVault(this.user.id, password, this.csrfToken).catch(() => {})
    },
    /**
     * Unlocks board accounts with the vault password. Until it is changed,
     * that is the Tanaka password, which the server also takes as a recent
     * proof, needed when this unlock creates or migrates the vault.
     */
    async unlockBoardAccounts(password: string) {
      if (!this.user) throw new Error('Sign in first.')
      if (this.user.hasPassword) {
        await tanakaRequest(accountPath + '/confirm-password', 'POST', { password }, this.csrfToken).catch(() => {})
      }
      await unlockVault(this.user.id, password, this.csrfToken)
    },
    /** Removes the login password; passkeys sign in from now on. */
    async removePassword() {
      const session = await withConfirmation(() =>
        tanakaRequest<AccountSession>(accountPath + '/password', 'DELETE', undefined, this.csrfToken))
      this.$patch({ ...session, loaded: true })
    },
    async updateName(name: string) {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      const session = await tanakaRequest<AccountSession>(
        accountPath + '/name',
        'PUT',
        { name },
        this.csrfToken
      )
      this.$patch({ ...session, loaded: true })
      await saveIdentity(session.user)
    },
    async setAvatar(board: string, postId: number, crop: AvatarCrop) {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      const session = await tanakaRequest<AccountSession>(
        accountPath + '/avatar',
        'PUT',
        { board, postId, crop },
        this.csrfToken
      )
      this.$patch({ ...session, loaded: true })
      await saveIdentity(session.user)
    },
    async removeAvatar() {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      const session = await tanakaRequest<AccountSession>(
        accountPath + '/avatar',
        'DELETE',
        undefined,
        this.csrfToken
      )
      this.$patch({ ...session, loaded: true })
      await saveIdentity(session.user)
    },
    async deleteAccount(id: number, proof: { password: string } | { credential: object }) {
      const path = accountPath + '/data/' + id + ('credential' in proof ? '/passkey' : '')
      const session = await tanakaRequest<AccountSession>(path, 'DELETE', proof, this.csrfToken)
      this.$patch({ ...session, loaded: true })
      offlineStatus.sessionCached = false
      await Promise.all([lockVault(id), saveIdentity(null)])
    },
    async logout() {
      const user = this.user?.id
      await lockVault(user)
      const session = await tanakaRequest<AccountSession>(accountPath + '/logout', 'POST', undefined, this.csrfToken)
      this.$patch({ ...session, loaded: true })
      offlineStatus.sessionCached = false
      await saveIdentity(null)
    }
  }
})
