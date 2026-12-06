/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/ban-types
  const component: DefineComponent<{}, {}, any>
  export default component
}

import 'vue-router'
declare module 'vue-router' {
  interface RouteMeta {
    // is optional
    nav?: {
      icon: string
      order?: number
      authOnly?: boolean
    }
    // must be declared by every route
    title: string
    requiresAuth: boolean
  }
}

import type { vThumb } from './directives/thumb'
declare module 'vue' {
  interface GlobalDirectives {
    vThumb: typeof vThumb
  }
}
