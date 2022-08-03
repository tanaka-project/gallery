import { createFetch } from '@vueuse/core'

const useApi = createFetch({
  baseUrl: import.meta.env.VITE_API_URL,
  options: {
    async beforeFetch({ options }) {
      options.headers = {
        authorization: localStorage.getItem('token')
      } as HeadersInit
      return { options }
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
  return useApi<T>(`${path}${params ? '?' : ''}${new URLSearchParams(params)}`)
}

export function usePost<T>(path: string, params?: unknown) {
  return useApi<T>(path).post(params)
}

export default useApi
