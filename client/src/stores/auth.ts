import { defineStore } from 'pinia'
import axios from 'axios'
import { router } from '@/main'

axios.defaults.baseURL = import.meta.env.VITE_API_URL
// axios.defaults.withCredentials = true

export const useAuthStore = defineStore({
  id: 'auth',
  state: () => ({
    authStatus: '',
    token: localStorage.getItem('token') || '',
    user_id: localStorage.getItem('user_id') || '',
    username: localStorage.getItem('username') || ''
  }),
  actions: {
    async login(credentials: { email: string; password: string }) {
      try {
        const { data: d } = await axios.post('auth.php', {
          request: 'login',
          ...credentials
        })
        localStorage.setItem('token', d.access_token)
        localStorage.setItem('user_id', d.user.id)
        localStorage.setItem('username', d.user.username)
        this.$patch({
          token: d.access_token,
          authStatus: 'success',
          user_id: d.user.id,
          username: d.user.username
        })
      } catch (error) {
        throw new Error('login ERROR')
      }
    },
    async logout() {
      try {
        await axios.post('../../auth.php', {
          request: 'logout',
          user_id: localStorage.getItem('user_id')
        })
        delete axios.defaults.headers.common['authorization']
        localStorage.removeItem('token')
        localStorage.removeItem('user_id')
        localStorage.removeItem('username')
        this.$patch({
          authStatus: '',
          token: '',
          user_id: '',
          username: ''
        })
        router.push('/login')
      } catch (error) {
        throw new Error('logout ERROR')
      }
    },
    async refreshTokens() {
      try {
        const { data: d } = await axios.post('auth.php', {
          request: 'refresh_tokens',
          token: localStorage.getItem('token')
        })
        localStorage.setItem('token', d.access_token)
        localStorage.setItem('user_id', d.user.id)
        localStorage.setItem('username', d.user.username)
        this.$patch({
          token: d.access_token,
          authStatus: 'success',
          user_id: d.user.id,
          username: d.user.username
        })
      } catch (error) {
        delete axios.defaults.headers.common['authorization']
        localStorage.removeItem('token')
        localStorage.removeItem('user_id')
        localStorage.removeItem('username')
        this.$patch({
          authStatus: error as string,
          token: '',
          user_id: '',
          username: ''
        })
        throw new Error('refreshToken ERROR')
      }
    },
    validateToken() {
      const base64Url = this.token.split('.')[1]
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map(function (c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
          })
          .join('')
      )
      const jwtPayload = JSON.parse(jsonPayload)
      if (jwtPayload.exp < Date.now() / 1000) {
        return false
      } else return true
    },
    setUsername(username: string) {
      localStorage.setItem('username', username)
      this.$patch({
        username: username
      })
    }
  },
  getters: {
    authStatus(state) {
      return state.authStatus
    },
    isLoggedIn(state) {
      return !!state.token
    }
  }
})
