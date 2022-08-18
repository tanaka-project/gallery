import { Ref } from 'vue'
import { rating } from 'zen-bridge/build/main/lib/types/aliases'

export interface IPillItem {
  el: Ref<HTMLElement>
  background?: string
}

export enum Fidelity {
  Preview = 'preview',
  Sample = 'sample',
  Full = 'full'
}

export interface CensorCriteria {
  ratings?: rating[]
  spoilers?: boolean
  tags?: string[]
}
