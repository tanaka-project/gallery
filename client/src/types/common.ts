// @TODO: export properly from the zen-bridge package
import { rating } from 'zen-bridge/build/main/lib/types/aliases'

export interface Credentials {
  email: string
  password: string
  remember?: boolean
}

export interface IPillItem {
  el: HTMLElement
  mode: number
}

export enum PreviewSize {
  Small = 150,
  Medium = 200,
  Large = 350,
  Huge = 600,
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
