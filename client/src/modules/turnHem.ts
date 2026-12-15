import { morphPath } from './morphPath'

// One pleat exits at the left tip as the next enters from the right.
// Collapsed segments keep the SVG commands paired throughout interpolation.
const start = 'M7 10.4C8.818 8 12.546 12.5 18 12.5L17.303 9.8C19.425 9.383 20.5 9.5 22 10L22 10C22 10 22 10 22 10'
const middle = 'M5.8 9C7 8 9 10 11.6 10.5L11 8.3C14 7.7 18 11 21.3 11.8L20.5 9.3C21 9 22 9 23 9.2'
const end = 'M7 10.4C7 10.4 7 10.4 7 10.4L7 10.4C8.818 8 12.546 12.5 18 12.5L17.303 9.8C19.425 9.383 20.5 9.5 22 10'
const hems = [start, middle, end]
const folds = [
  'M7 10.4L14.879 2M17.303 9.8L20.5 4M22 10L25 5',
  'M5.8 9L14.879 2M11 8.3L16.8 2M20.5 9.3L22.5 4',
  'M7 10.4L14.879 2M7 10.4L14.879 2M17.303 9.8L20.5 4'
]
const lining = [
  'M7 10.4C7.135 12.529 8.212 15.2 13.061 17.6L13.667 16.4C16.23 18.772 17.303 19.5 20 20.5L20 20.5C20 20.5 20 20.5 20 20.5M13.667 16.4L15.5 12.5M20 20.5L24 12',
  'M5.8 9C6 11 7 13 8.7 13.8L9.5 12.6C11 15 14 18 17 18.8L17.6 17.4C19 19 20 19 22 20M9.5 12.6L11 10M17.6 17.4L20 11.5',
  'M7 10.4C7 10.4 7 10.4 7 10.4L7 10.4C7.135 12.529 8.212 15.2 13.061 17.6L13.667 16.4C16.23 18.772 17.303 19.5 20 20.5M7 10.4L7 10.4M13.667 16.4L15.5 12.5'
]

export function turnHem(icon: SVGSVGElement) {
  const turn = icon.querySelector('.turn')
  if (!turn) return
  icon.getAnimations({ subtree: true }).forEach(animation => animation.cancel())
  const duration = 1250
  const clock = turn.animate({ opacity: [1, 1] }, { duration, easing: 'ease-in-out' })
  const morph = (selector: string, paths: string[], offset = .5) => {
    morphPath(turn.querySelector(selector)!, clock, () =>
      paths.map((d, i) => ({ d, offset: [0, offset, 1][i] })))
  }
  morph('.hem', hems)
  morph('.folds', folds)
  morph('.fabric', hems.map(path => path + 'L24 0H17Z'))
  morph('.lining', lining, .56)
  icon.querySelector('.still')?.animate({ opacity: [0, 0] }, duration)
}
