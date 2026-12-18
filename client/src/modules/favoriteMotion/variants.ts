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

export type Rank = typeof weighted[number]['rank']

export function rankOf(name: Variant): Rank | undefined {
  return weighted.find(tier => (tier.names as readonly Variant[]).includes(name))?.rank
}

/**
 * Where a favorite plays: the action tile, the glass button, or the glass
 * button over a grid tile, which hands its SSR scenes the whole grid tile.
 */
export type Stage = 'tile' | 'glass' | 'grid'

// A rank forced for testing in the Controls kitchen. Device-local, kept until reset.
const forcedKey = 'tanaka-gacha-rank'
export const forcedRanks = ['Random', 'N', 'R', 'SR', 'SSR'] as const
export type ForcedRank = typeof forcedRanks[number]

export function forcedRank(): ForcedRank {
  try {
    const saved = localStorage.getItem(forcedKey)
    return forcedRanks.find(rank => rank === saved) ?? 'Random'
  } catch {
    return 'Random'
  }
}

export function forceRank(rank: ForcedRank) {
  try {
    if (rank === 'Random') localStorage.removeItem(forcedKey)
    else localStorage.setItem(forcedKey, rank)
  } catch { /* Testing aid only. */ }
}

export function drawVariant(stage: Stage): Variant {
  // The glass button alone has no SSR scenes, so SR takes the remaining 15%.
  const tiers = weighted.filter(tier => stage !== 'glass' || tier.rank !== 'SSR')
  const forced = forcedRank()
  const pick = tiers.some(tier => tier.rank === forced) ? forced : undefined
  let roll = Math.random() * 100
  for (const tier of tiers) {
    if (pick ? tier.rank === pick : roll < tier.weight || tier === tiers.at(-1)) {
      const pool = tier.names.filter(name => stage === 'tile' || tier.rank !== 'SR' || compactScenes.has(name))
      const choices = pool.length > 1 ? pool.filter(name => name !== last) : pool
      last = choices[Math.floor(Math.random() * choices.length)]
      return last
    }
    roll -= tier.weight
  }
  return 'Classic'
}
