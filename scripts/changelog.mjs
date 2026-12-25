import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const ALLOWED_SECTIONS = ['Added', 'Improved', 'Changed', 'Fixed', 'Removed']

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const RELEASE_HEADING_RE = /^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})$/
const SECTION_HEADING_RE = /^### (.+)$/
const PLACEHOLDER_RE = /\b(TODO|TBD|FIXME|XXX)\b/i

function parseSemver(version) {
  const match = SEMVER_RE.exec(version)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compareSemver(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

function isValidDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

/**
 * Parses and validates Tanaka's CHANGELOG.md.
 * Throws an Error with all validation problems if the file is malformed.
 */
export function parseChangelog(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const errors = []
  const releases = []

  let current = null
  let currentSection = null
  let noteLines = []
  let seenNote = false
  const seenVersions = new Set()

  const finishSection = () => {
    if (!currentSection) return
    if (currentSection.items.length === 0) {
      errors.push(`Release ${current.version}: section "### ${currentSection.title}" has no bullet items.`)
    }
    current.sections.push(currentSection)
    currentSection = null
  }

  const finishRelease = () => {
    if (!current) return
    finishSection()
    current.note = noteLines.join(' ').replace(/\s+/g, ' ').trim()
    if (!current.note) {
      errors.push(`Release ${current.version}: missing Tanaka quote (> ...) under the version heading.`)
    } else if (PLACEHOLDER_RE.test(current.note)) {
      errors.push(`Release ${current.version}: Tanaka quote contains a placeholder token.`)
    }
    if (current.sections.length === 0) {
      errors.push(`Release ${current.version}: must contain at least one change section (${ALLOWED_SECTIONS.join(', ')}).`)
    }
    const bodyParts = []
    if (current.note) bodyParts.push(`> ${current.note}`)
    for (const sec of current.sections) {
      bodyParts.push(`### ${sec.title}\n${sec.items.map((item) => `- ${item}`).join('\n')}`)
    }
    current.body = bodyParts.join('\n\n')
    releases.push(current)
    current = null
    noteLines = []
    seenNote = false
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1
    const raw = lines[i]
    const trimmed = raw.trim()

    // Before the first release heading: allow title and intro prose
    if (!current) {
      if (raw.startsWith('## ')) {
        const match = RELEASE_HEADING_RE.exec(trimmed)
        if (!match) {
          errors.push(`Line ${lineNo}: invalid release heading "${trimmed}". Expected "## [X.Y.Z] - YYYY-MM-DD".`)
          continue
        }
        const [, version, date] = match
        const parsed = parseSemver(version)
        if (!parsed) {
          errors.push(`Line ${lineNo}: invalid SemVer "${version}". Expected MAJOR.MINOR.PATCH without "v" prefix.`)
        }
        if (!isValidDate(date)) {
          errors.push(`Line ${lineNo}: invalid calendar date "${date}".`)
        }
        if (seenVersions.has(version)) {
          errors.push(`Line ${lineNo}: duplicate release version "${version}".`)
        }
        seenVersions.add(version)
        current = { version, parsed, date, note: '', sections: [], body: '' }
        noteLines = []
        seenNote = false
      }
      continue
    }

    // Inside a release
    if (raw.startsWith('## ')) {
      finishRelease()
      const match = RELEASE_HEADING_RE.exec(trimmed)
      if (!match) {
        errors.push(`Line ${lineNo}: invalid release heading "${trimmed}". Expected "## [X.Y.Z] - YYYY-MM-DD".`)
        continue
      }
      const [, version, date] = match
      const parsed = parseSemver(version)
      if (!parsed) {
        errors.push(`Line ${lineNo}: invalid SemVer "${version}". Expected MAJOR.MINOR.PATCH without "v" prefix.`)
      }
      if (!isValidDate(date)) {
        errors.push(`Line ${lineNo}: invalid calendar date "${date}".`)
      }
      if (seenVersions.has(version)) {
        errors.push(`Line ${lineNo}: duplicate release version "${version}".`)
      }
      seenVersions.add(version)
      current = { version, parsed, date, note: '', sections: [], body: '' }
      noteLines = []
      seenNote = false
      continue
    }

    if (trimmed === '') continue

    if (raw.startsWith('>')) {
      if (currentSection) {
        errors.push(`Line ${lineNo}: blockquote must appear directly under the release heading, before any ### section.`)
        continue
      }
      seenNote = true
      const quoteText = raw.replace(/^>\s?/, '').trim()
      if (quoteText) noteLines.push(quoteText)
      continue
    }

    if (raw.startsWith('### ')) {
      finishSection()
      const match = SECTION_HEADING_RE.exec(trimmed)
      const title = match ? match[1].trim() : ''
      if (!ALLOWED_SECTIONS.includes(title)) {
        errors.push(`Line ${lineNo}: unknown section "### ${title}". Allowed: ${ALLOWED_SECTIONS.join(', ')}.`)
        currentSection = { title, items: [] }
        continue
      }
      if (current.sections.some((s) => s.title === title)) {
        errors.push(`Line ${lineNo}: duplicate section "### ${title}" in release ${current.version}.`)
      }
      currentSection = { title, items: [] }
      continue
    }

    if (raw.startsWith('- ')) {
      if (!currentSection) {
        errors.push(`Line ${lineNo}: bullet item must be inside a ### section (${ALLOWED_SECTIONS.join(', ')}).`)
        continue
      }
      const text = raw.slice(2).trim()
      if (!text) {
        errors.push(`Line ${lineNo}: empty bullet item.`)
        continue
      }
      if (PLACEHOLDER_RE.test(text)) {
        errors.push(`Line ${lineNo}: bullet item contains a placeholder token: "${text}".`)
      }
      currentSection.items.push(text)
      continue
    }

    if (!seenNote && !currentSection) {
      errors.push(`Line ${lineNo}: unexpected line "${trimmed}". Put Tanaka's note in a blockquote (> ...) or start a ### section.`)
    } else {
      errors.push(`Line ${lineNo}: unexpected line "${trimmed}". Use single-line "- " bullets inside ### sections.`)
    }
  }

  finishRelease()

  if (releases.length === 0) {
    errors.push('CHANGELOG.md must contain at least one release section (## [X.Y.Z] - YYYY-MM-DD).')
  }

  for (let i = 1; i < releases.length; i++) {
    const prev = releases[i - 1]
    const curr = releases[i]
    if (prev.parsed && curr.parsed && compareSemver(prev.parsed, curr.parsed) <= 0) {
      errors.push(`Releases must be ordered newest-first: ${prev.version} appears above ${curr.version}.`)
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid CHANGELOG.md:\n- ${errors.join('\n- ')}`)
  }

  return {
    latestVersion: releases[0].version,
    releases: releases.map(({ parsed: _parsed, ...rest }) => rest),
  }
}

export function loadChangelog(changelogPath) {
  const source = readFileSync(changelogPath, 'utf8')
  return parseChangelog(source)
}

function runCli(argv) {
  const args = argv.slice(2)
  const command = args[0] || 'validate'

  let filePath = resolve(fileURLToPath(new URL('../CHANGELOG.md', import.meta.url)))
  let version = null
  let allowAnyPosition = false

  for (let i = 1; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--file' && args[i + 1]) {
      filePath = resolve(args[++i])
    } else if (arg === '--version' && args[i + 1]) {
      version = args[++i].replace(/^v/, '')
    } else if (arg === '--any-position') {
      allowAnyPosition = true
    } else {
      console.error(`Unknown argument: ${arg}`)
      process.exit(2)
    }
  }

  const data = loadChangelog(filePath)

  if (command === 'latest') {
    process.stdout.write(`${data.latestVersion}\n`)
    return
  }

  if (command === 'notes') {
    const targetVersion = version || data.latestVersion
    const release = data.releases.find((r) => r.version === targetVersion)
    if (!release) {
      console.error(`Release ${targetVersion} not found in ${filePath}.`)
      process.exit(1)
    }
    process.stdout.write(`${release.body}\n`)
    return
  }

  if (command === 'validate') {
    if (version) {
      const release = data.releases.find((r) => r.version === version)
      if (!release) {
        console.error(`Release ${version} not found in ${filePath}.`)
        process.exit(1)
      }
      if (!allowAnyPosition && data.latestVersion !== version) {
        console.error(`Expected ${version} to be the latest release in ${filePath}, found ${data.latestVersion}.`)
        process.exit(1)
      }
    }
    console.log(`CHANGELOG.md OK (${data.releases.length} release${data.releases.length === 1 ? '' : 's'}, latest: v${data.latestVersion})`)
    return
  }

  console.error(`Unknown command: ${command}. Expected validate, notes, or latest.`)
  process.exit(2)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    runCli(process.argv)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
