import { defineStore } from 'pinia'
import { tanakaRequest } from '@/modules/tanakaApi'
import { lockVault, unlockVault } from '@/modules/vault'
import type { Credentials } from '@/types/common'

interface User {
  id: number
  name: string
  email: string
}

interface Session {
  user: User | null
  csrfToken: string
}

const accountPath = '/account'
let loadingSession: Promise<void> | undefined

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
      const session = await tanakaRequest<Session>(accountPath)
      this.$patch({ ...session, loaded: true })
    },
    ensureSession() {
      if (this.loaded) return Promise.resolve()
      loadingSession ??= this.readAccount().catch(() => {}).finally(() => {
        loadingSession = undefined
      })
      return loadingSession
    },
    async login(credentials: Credentials) {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      const session = await tanakaRequest<Session>(accountPath + '/login', 'POST', credentials, this.csrfToken)
      this.$patch({ ...session, loaded: true })
      await this.openVault(credentials.password)
    },
    async register(name: string, credentials: Credentials) {
      await this.ensureSession()
      if (!this.csrfToken) await this.readAccount()
      const session = await tanakaRequest<Session>(
        accountPath + '/register', 'POST', { name, ...credentials }, this.csrfToken
      )
      this.$patch({ ...session, loaded: true })
      await this.openVault(credentials.password)
    },
    /** Unlocks board accounts with a password the server has just accepted. */
    async openVault(password: string) {
      if (!this.user) return
      // Board accounts stay locked if this fails; Preferences offers to retry.
      await unlockVault(this.user.id, password, this.csrfToken).catch(() => {})
    },
    /** Confirms the password with the server, then unlocks board accounts on this device. */
    async unlockBoardAccounts(password: string) {
      if (!this.user) throw new Error('Sign in first.')
      await tanakaRequest(accountPath + '/confirm-password', 'POST', { password }, this.csrfToken)
      await unlockVault(this.user.id, password, this.csrfToken)
    },
    async logout() {
      const user = this.user?.id
      await lockVault(user)
      const session = await tanakaRequest<Session>(accountPath + '/logout', 'POST', undefined, this.csrfToken)
      this.$patch({ ...session, loaded: true })
    }
  }
})
