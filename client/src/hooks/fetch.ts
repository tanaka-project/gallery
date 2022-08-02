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

export default useApi
