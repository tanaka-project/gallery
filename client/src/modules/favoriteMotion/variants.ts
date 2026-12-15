const weighted = [
  { rank: 'N', weight: 65, names: ['Classic', 'Twinkle', 'Orbit'] },
  { rank: 'R', weight: 20, names: ['Draw', 'Bloom'] },
  { rank: 'SR', weight: 12, names: ['Shooting star', 'Blossom', 'Position Zero', 'Phosphophyllite', 'Fate', 'Star Seeds', 'Nullpo', 'Bocchi.exe', 'Haruhikage', 'Tanaka desu!', 'Harapeko', 'Sandevistan', 'ZING!', 'Absolute Destiny', 'Haruka', 'Nichijou', 'Endless Eight'] },
  { rank: 'SSR', weight: 3, names: ['Twinkle Imagination', 'Unlimited Blade Works', 'Itano Circus', 'Time Stop', 'Thermoptic', 'Seizon Senryaku', 'Third Impact', 'Donuts', 'Moon Prism', 'READY!!', 'Vacuum Butt Cannon', 'The World of the Drawings'] },
] as const

export const rarities = [
  ...weighted.map(tier => ({ ...tier, rate: `${tier.weight}%` })),
  { rank: 'UR', rate: '—', names: [] },
  { rank: 'Special', rate: 'Conditional', names: ['Reunion'] }
] as const
export type Variant = typeof rarities[number]['names'][number]

// The glass button has room for SVG choreography, but no rectangular stage.
const compactScenes = new Set<Variant>(['Shooting star', 'Blossom', 'Phosphophyllite', 'Fate', 'Star Seeds', 'Endless Eight'])
let last: Variant | undefined

export function drawVariant(compact: boolean): Variant {
  let roll = Math.random() * 100
  for (const tier of weighted) {
    // The glass button has no SSR scenes, so SR takes the remaining 15%.
    if (roll < tier.weight || (compact && tier.rank === 'SR')) {
      const pool = tier.names.filter(name =>
        !compact || tier.rank === 'N' || tier.rank === 'R' || compactScenes.has(name))
      const choices = pool.length > 1 ? pool.filter(name => name !== last) : pool
      last = choices[Math.floor(Math.random() * choices.length)]
      return last
    }
    roll -= tier.weight
  }
  return 'Classic'
}
