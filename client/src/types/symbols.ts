import { ComputedRef, InjectionKey } from 'vue'

export const isMobileKey: InjectionKey<ComputedRef<boolean>> =
  Symbol('is-mobile')
