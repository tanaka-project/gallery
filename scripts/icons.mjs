#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const iconsDir = join(root, 'client/src/icons')
const galleryAssetsDir = join(root, 'client/src/assets/gallery')
const searchAssetsDir = join(root, 'client/src/assets/search')

function walkSvg(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.svg'))
    .sort()
    .map((file) => join(dir, file))
}

export function validateIcons() {
  const errors = []

  for (const file of walkSvg(iconsDir)) {
    const rel = relative(root, file)
    const svg = readFileSync(file, 'utf8')
    const isUi = rel.startsWith('client/src/icons/ui/')

    if (!/viewBox="0 0 24 24"/.test(svg)) {
      errors.push(`${rel}: must use viewBox="0 0 24 24"`)
    }

    if (isUi) {
      if (/\s(width|height)="[^"]*"/.test(svg.match(/<svg[^>]*>/)?.[0] ?? '')) {
        errors.push(`${rel}: ui icons must not declare width/height on <svg>`)
      }
      if (/stroke-width=/.test(svg)) {
        errors.push(`${rel}: ui icons must inherit stroke-width from <Icon> (default 2)`)
      }
      if (!/stroke="currentColor"/.test(svg)) {
        errors.push(`${rel}: ui icons must use stroke="currentColor"`)
      }
      if (!/stroke-linecap="round"/.test(svg) || !/stroke-linejoin="round"/.test(svg)) {
        errors.push(`${rel}: ui icons must use round stroke-linecap and stroke-linejoin`)
      }
      if (/(stroke|fill)="(?!none|currentColor)[^"]+"/.test(svg)) {
        errors.push(`${rel}: ui icons must not hardcode colours`)
      }
    }
  }

  for (const file of walkSvg(galleryAssetsDir)) {
    const rel = relative(root, file)
    if (!rel.endsWith('/cursor-actual-size.svg')) {
      errors.push(`${rel}: UI icons belong in client/src/icons/, not client/src/assets/gallery/`)
    }
  }

  for (const file of walkSvg(searchAssetsDir)) {
    const rel = relative(root, file)
    errors.push(`${rel}: UI icons belong in client/src/icons/, not client/src/assets/search/`)
  }

  return errors
}

if (process.argv[2] === 'validate') {
  const errors = validateIcons()
  if (errors.length > 0) {
    console.error('Icon validation failed:')
    for (const error of errors) console.error(`  - ${error}`)
    process.exit(1)
  }
  console.log(`Icons OK (${walkSvg(iconsDir).length} sprite icons)`)
} else {
  console.error('Usage: node scripts/icons.mjs validate')
  process.exit(1)
}
