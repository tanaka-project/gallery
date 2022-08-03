import { createFetch } from '@vueuse/core'

const useApi = createFetch({
  baseUrl: import.meta.env.VITE_API_URL,
  options: {
    // async beforeFetch({ options }) {
    //   const myToken = await getMyToken()
    //   options.headers.Authorization = `Bearer ${myToken}`
    //   return { options }
    // }
  },
  fetchOptions: {
    mode: 'cors'
  }
})

export function useGet(
  path: string,
  params?: ConstructorParameters<typeof URLSearchParams>[0]
) {
  return useApi(`${path}${params ? '?' : ''}${new URLSearchParams(params)}`)
}

export function usePost(path: string, params?: unknown) {
  return useApi(path).post(params)
}

export default useApi
