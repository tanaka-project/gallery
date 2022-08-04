import { createFetch } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()

function getToken() {
  return localStorage.getItem('token')
}

function buildQueryString(
  path: string,
  params?: ConstructorParameters<typeof URLSearchParams>[0]
) {
  const hasParams = params && Object.keys(params).length > 0
  return `${path}${hasParams ? '?' : ''}${new URLSearchParams(params)}`
}

function redoFetch(url: string, data = {}, method = 'GET') {
  return fetch(url, {
    method,
    headers: {
      authorization: getToken()
    } as HeadersInit,
    body: method === 'GET' ? null : JSON.stringify(data)
  })
}

const useApi = createFetch({
  //baseUrl: import.meta.env.VITE_API_URL, TODO LOL
  options: {
    async beforeFetch({ options }) {
      options.headers = {
        authorization: getToken()
      } as HeadersInit
      return { options }
    },
    async onFetchError({ data, response }) {
      if (response && response.status === 401) {
        const errorData = JSON.parse(data)
        try {
          await authStore.refreshTokens()
          const reResponse = await redoFetch(
            response.url,
            { request: errorData.request, ...errorData.data },
            errorData.method
          )
          const reData = await reResponse.text()
          return { data: reData, response: reResponse }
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
  }
})

export function useGet<T>(
  path: string,
  params?: ConstructorParameters<typeof URLSearchParams>[0]
) {
  return useApi<T>(buildQueryString(path, params))
}

export function usePost<T>(path: string, params?: unknown) {
  return useApi<T>(path).post(params)
}

export default useApi
