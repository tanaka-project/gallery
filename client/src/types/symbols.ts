import { ComputedRef, InjectionKey } from 'vue'

/** Opens the wiki card for a page title, springing out of the link that asked. */
export const openWikiKey: InjectionKey<(title: string, from: HTMLElement) => void> =
  Symbol('open-wiki')

export const isMobileKey: InjectionKey<ComputedRef<boolean>> =
  Symbol('is-mobile')
