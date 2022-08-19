import { Ref } from 'vue'

// @TODO: export properly from the zen-bridge package
import { rating } from 'zen-bridge/build/main/lib/types/aliases'

export type Credentials = { email: string; password: string }

export interface IPillItem {
  el: Ref<HTMLElement>
  background?: string
}

export enum PreviewSize {
  Small = 100,
  Medium = 200,
  Large = 400,
  Huge = 800,
  Full = Infinity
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
