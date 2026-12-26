// A small monoline alphabet for English month abbreviations, dates and scores.
// Each glyph has a 6 × 10 writing area. Repeated digits alternate pen shapes.
const ink: Record<string, string[]> = {
  '#': ['M2 1L1 10M5 1L4 10M0 4H6M0 7H6'],
  '0': ['M4 1C0 0 -1 10 2 10S8 0 4 1', 'M3 1C0 2 -1 10 3 10S7 -1 3 1M1 8L5 3'],
  '1': ['M1 4L4 1L3 10', 'M1 3L4 1L3 10M1 10L5 10'],
  '2': ['M1 3Q4 -1 5 2C7 5 2 7 0 10L6 9', 'M0 4C2 -2 9 1 4 6L1 9Q2 8 6 10'],
  '3': ['M1 2Q8 -1 3 5C9 5 4 13 0 9', 'M1 2L6 1L2 5Q6 4 5 7T0 10'],
  '4': ['M4 1L0 7L6 6M5 4L4 10', 'M2 1L0 6L6 6M5 1L4 10'],
  '5': ['M6 1L2 1L1 5C7 2 7 12 0 10', 'M6 1L2 2L1 5Q7 4 5 8Q3 11 0 9'],
  '6': ['M6 1C1 1 -2 10 2 10S7 3 1 6', 'M5 1Q-2 8 2 10C7 11 7 3 1 6'],
  '7': ['M0 2L6 1L2 10M1 6L6 5', 'M0 3L0 1L6 1Q3 6 2 10'],
  '8': ['M4 1C-4 3 9 8 4 10S-1 7 3 5S7 0 4 1','M3 5C-3 1 8 -1 5 3L1 7C-2 12 9 11 4 6Z'],
  '9': ['M5 4C6 -2 0 2 1 5Q2 7 5 4L3 10', 'M5 2C1 -2 -1 8 4 5L6 2Q5 9 1 10'],
  H: ['M1 1L0 10M6 1L5 10M1 6L5 5'], I: ['M2 1H5M4 1L3 10M1 10H5'],
  K: ['M1 1L0 10M6 1L1 6L6 10'], W: ['M0 1L1 10L3 5L5 10L6 1'],
  '!': ['M4 1L3 7M3 10H3.2'], '?': ['M0 3C1 -1 8 1 5 4L3 7M3 10H3.2'],
  '/': ['M0 10L6 1'], '.': ['M3 10H3.3'], '~': ['M0 6Q1 4 3 6T6 5'],
  A: ['M0 10L4 1L6 10M1 7L5 6'], B: ['M1 10L2 1C8 0 6 4 2 5C8 4 7 10 1 10'],
  C: ['M6 2C2 -2 -2 12 5 9'], D: ['M1 10L2 1C8 1 7 10 1 10'],
  E: ['M6 1L2 2L1 10L6 9M1 6L5 5'], F: ['M1 10L2 2L6 1M1 6L5 5'],
  G: ['M6 2C2 -2 -2 11 3 10Q6 10 6 6L4 6'], J: ['M2 2L6 1M5 2Q5 14 0 8'],
  L: ['M2 1L1 10L6 9'], M: ['M0 10L1 1L3 7L6 1L6 10'],
  N: ['M0 10L1 1L5 10L6 1'], O: ['M4 1C0 0 -1 10 2 10C6 11 8 1 4 1'],
  P: ['M1 10L2 1C9 0 6 6 2 6'], R: ['M1 10L2 1C8 0 7 5 2 5L6 10'],
  S: ['M6 2C3 -1 -1 3 3 5S6 12 0 9'], T: ['M0 2L6 1M4 2L3 10'],
  U: ['M1 1Q-1 10 2 10Q5 11 6 1'], V: ['M1 1L2 10L6 1'],
  Y: ['M0 1L3 5L6 1M3 5L2 10'], ':': ['M3 4L3 4.4M3 8L3 8.4'],
  '·': ['M3 5L3 6'], ',': ['M3 9L2 11'], '+': ['M0 6L6 5M3 3L3 9'],
  '-': ['M0 6L6 5'], '★': ['M0 4L6 4L1 9L3 1L6 9Z']
}

export function lettering(text: string, seed: number, lowercase?: Record<string, string>) {
  let width = 0
  const repeats = new Map<string, number>()
  const letters = []
  for (const char of text) {
    const paths = lowercase?.[char] ? [lowercase[char]] : ink[char.toUpperCase()]
    if (paths) {
      const n = repeats.get(char) ?? 0
      repeats.set(char, n + 1)
      const tilt = ((seed % 31 + width * 3) % 7) - 3
      letters.push({ x: width, path: paths[(seed + n) % paths.length], tilt })
    } else if (char.trim()) return
    width += char === ' ' ? 4 : ':·,.!'.includes(char) ? 5 : 8
  }
  return { width, letters }
}
