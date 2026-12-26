export interface ArchiveRange {
  start: number
  end: number
}

type Edge = 'oldest' | 'newest'

// One cache per mounted gallery. Never share private queries across accounts.
export function archiveRanges() {
  const cache = new Map<string, ArchiveRange & { expires: number }>()
  return async (key: string, known: Partial<Record<Edge, number>>, lookup: (edge: Edge) => Promise<number>) => {
    const cached = cache.get(key)
    const expires = cached && cached.expires > Date.now() ? cached.expires : Date.now() + 300_000
    const edge = (name: Edge) => {
      const value = known[name]
      if (value !== undefined && Number.isFinite(value)) return value
      if (cached && cached.expires > Date.now()) return name === 'oldest' ? cached.start : cached.end
      return lookup(name)
    }
    const [start, end] = await Promise.all([edge('oldest'), edge('newest')])
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return
    cache.delete(key)
    cache.set(key, { start, end, expires })
    if (cache.size > 24) cache.delete(cache.keys().next().value!)
    return { start, end }
  }
}
