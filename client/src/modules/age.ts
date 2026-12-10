// How long ago a board timestamp was, in words ("4 years ago"). Undefined when
// the board gave no usable time.
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]

export function ageOf(createdAt: unknown): string | undefined {
  const time = Date.parse(String(createdAt ?? ''))
  if (!Number.isFinite(time)) return undefined
  const seconds = (time - Date.now()) / 1000
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  return 'just now'
}
