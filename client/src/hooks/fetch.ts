import { createFetch } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()

function getToken() {
  return localStorage.getItem('token')
}

function redoFetch(url: string, data = {}, method = 'GET') {
  return fetch(url, {
    method,
    headers: {
      authorization: getToken()
    } as HeadersInit,
    body: JSON.stringify(data)
  })
}

const useApi = createFetch({
  //baseUrl: import.meta.env.VITE_API_URL, TODO LOL
  options: {
    async beforeFetch({ options }) {
      console.log('beforeFetch', options)
      options.headers = {
        authorization: getToken()
      } as HeadersInit
      return { options }
    },
    async onFetchError({ data, response }) {
      if (response && response.status === 401) {
        console.log('onFetchError', data, response)
        await authStore.refreshTokens()
        try {
          const reResponse = await redoFetch(
            response.url,
            data.input,
            data.method
          )
          const jsonData = await reResponse.json()
          return { data: jsonData, response: reResponse }
        } catch (error) {
          console.error(error)
          authStore.logout()
        }
      }
      return { data, response }
    }
  },
  fetchOptions: {
    mode: 'cors'
    // credentials: 'include'
  }
})

export function useGet<T>(
  path: string,
  params?: ConstructorParameters<typeof URLSearchParams>[0]
) {
  return useApi<T>(`${path}${params ? '?' : ''}${new URLSearchParams(params)}`)
}

export function usePost<T>(path: string, params?: unknown) {
  return useApi<T>(path).post(params)
}

export default useApi
