import type { InjectionKey, Ref } from 'vue'

// Shared by the controls kitchen page and its specimens.
export type ForcedState = 'live' | 'hover' | 'press' | 'focus' | 'disabled'
export type Backdrop = 'sky' | 'surface' | 'photo'

export interface KitchenState {
  forced: Ref<ForcedState>
  backdrop: Ref<Backdrop>
  boxes: Ref<boolean>
  notes: Ref<Record<string, string>>
}

export const kitchenKey: InjectionKey<KitchenState> = Symbol('kitchen')
