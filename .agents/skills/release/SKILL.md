---
name: release
description: Prepare a human-readable, slop-free Tanaka release entry in CHANGELOG.md, validate it, and tag a new SemVer release on neoslop. Use whenever preparing a new update or benchmarking/backfilling changelog entries from git history.
---

# Tanaka Release & Changelog Skill

Use this skill whenever preparing a Tanaka release (or drafting/backfilling changelog entries from a commit range).

## Source of truth

`CHANGELOG.md` at the repository root is the single source of truth for:
- the in-app `/changelog` page and version readout (parsed at build time by Vite),
- Sentry/Bugsink release names (`tanaka@X.Y.Z`), and
- GitHub Releases (published by `.github/workflows/release.yml` on tag push).

Every release must pass `node scripts/changelog.mjs validate --version X.Y.Z`.

## Versioning

Tanaka uses SemVer `MAJOR.MINOR.PATCH` (`vX.Y.Z` git tags, `X.Y.Z` in `CHANGELOG.md`):
- While in beta (`0.x.y`):
  - **Minor (`0.x.0`)**: new user-facing features, visible UX redesigns, or a substantial bundle of improvements.
  - **Patch (`0.x.y`)**: bug fixes, gesture/layout fixes, and smaller adjustments.
- **`1.0.0`**: only when explicitly leaving beta.

## Step-by-step workflow

### 0. Read the house style

Read the latest 3–5 approved releases in `CHANGELOG.md` (all if fewer).
Look up older entries for similar features when useful. Start with committed
entries and include local edits the maintainer has explicitly approved.
Skip unreviewed drafts and placeholders.

Notice the voice, level of detail, grouping, omissions and how claims are
qualified. Prefer the maintainer's final wording over earlier drafts.
Borrow the judgment without recycling sentences, jokes or opening formulas.
Verify facts independently against the requested history.

### 1. Inspect the commit range

- For a normal release on `neoslop`:
  ```bash
  git describe --tags --abbrev=0
  git log --reverse --format="%h %ad %s" --date=short <last-tag>..HEAD
  git diff --stat <last-tag>..HEAD
  ```
- For a historical backfill or model benchmark, use the explicit `<from>..<to>` commit range requested by the user.
- If a commit subject is vague or seems to supersede an earlier commit in the same range, inspect the commit message or diff (`git show --stat <sha>`) so you describe the **final** user-visible behavior accurately.

### 2. Filter and group changes

Write strictly from the **user's perspective**.

**Drop completely** (unless they directly fix a user-visible bug):
- Internal refactors, file/type renames, lint/typecheck fixes, test-only commits.
- Build/CI/Docker/dev-script tweaks (`BuildKit cache`, `components.d.ts`, `ci.yml`).
- Developer-only `/kitchen/*` experiments that did not ship to real pages.
- Intermediate WIP commits that were tweaked or reverted later in the same range.

**Collapse related commits:**
- If 8 commits iterate on iOS standalone swipe physics, write **one** clear bullet about the final result.
- Group what remains under only the sections that apply:
  - `### Added` — new features or pages.
  - `### Improved` — noticeable upgrades to existing features, gestures, speed, or clarity.
  - `### Changed` — intentional behavior changes users should know about.
  - `### Fixed` — bugs that broke or degraded user-visible behavior.
  - `### Removed` — removed features or options.

### 3. Write without slop

#### Format (strictly enforced by `scripts/changelog.mjs`)

```markdown
## [X.Y.Z] - YYYY-MM-DD

> One or two short, playful sentences in Tanaka's voice referencing something from this release.

### Added
- Concise, concrete, user-facing sentence.

### Fixed
- Another concise, concrete sentence.
```

#### Tanaka's quote (`> ...`)
- **1 to 2 short sentences** directly under `## [X.Y.Z] - YYYY-MM-DD`.
- Let Tanaka react to one detail of the release. A pun, small observation,
  ridiculous conclusion or tiny story is enough.
- Keep her cheerful, confident, a little peculiar and occasionally oblivious.
  She can refer to herself in third person. See `server/mail.go` for a
  secondary voice reference.
- Favor rhythm and wordplay. Magical girls, winter, food, seasonal references
  and everyday misadventures are welcome when they fit naturally.
- Keep the joke accessible without knowledge of the anime. Avoid marketing
  language, forced enthusiasm and generic update jokes.

#### Bullet points (`- ...`)
- Purely factual, direct, plain English. No jokes in the bullets — save the playfulness for the quote.
- One clear sentence per bullet. Start with what changed for the user, not how it was coded.
- **Banned AI slop & filler:** never write *streamlined, enhanced, robust, seamless, elevated, refined, polished, optimized, improved overall experience, better UX, various fixes, under-the-hood improvements*.
- **No implementation leakage:** never mention component names (`BetaBadge`, `PopMenu`, `SearchPanel`), CSS/DOM internals (`popover=manual`, `clip-path`, `scroll-snap`, `z-index`, `top layer`), or internal files/branches.

#### Editorial judgment

- Name the affected feature or action using Tanaka's terminology. Specify
  mobile, desktop, browser or installed app when it changes who is affected.
- Describe the observable result. Skip timing constants, thresholds and
  gesture heuristics unless users need them to operate the feature.
- Stop once the reader knows what changed. Omit technical causes that add
  no practical information.
- Match certainty to evidence. For partial improvements, "more reliably",
  "less likely" or "a little better" can be enough when the interaction is
  clear. Reserve "no longer" for confirmed fixes.
- Preserve meaningful details about privacy, permissions, defaults, data
  usage and changes to existing behavior.
- Leave a clue for easter eggs. Let readers discover the location,
  interaction and reward.
- Omit incidental decoration, animation tweaks and redundant details unless
  they have a meaningful effect or are a highlight of the release.

#### Editorial pass

Read the draft alongside approved releases and revise silently before review.

- Does it sound at home among the other entries?
- Can readers recognize the feature without reading the code?
- Can any bullet lose its last few words without losing useful meaning?
- Does any claim promise more than the change delivers?
- Is any bullet here only because someone spent time implementing it?
- Does the quote vary its idea, opening and punchline from nearby releases?
- Have you preserved surprises worth discovering?

### 4. Review with the user first

- Present the proposed version number and the exact Markdown block for review.
- If the user asked for a dry-run, backfill draft, or model comparison, **stop here** and do not edit files or create tags.

### 5. Apply, validate, and tag (after user approval)

1. Prepend the new release block right below the intro in `CHANGELOG.md` (newest-first).
2. Run validation and local CI checks:
   ```bash
   node scripts/changelog.mjs validate --version X.Y.Z
   (cd client && npm run typecheck && npm run build)
   (cd server && go test ./...)
   ```
3. Commit and create an annotated tag on `neoslop`:
   ```bash
   git add CHANGELOG.md
   git commit -m "release: vX.Y.Z"
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   ```
4. **Do not push** unless the user explicitly asks to release now. Give them the exact command:
   ```bash
   git push origin neoslop vX.Y.Z
   ```
   Pushing `vX.Y.Z` triggers `.github/workflows/release.yml`, which verifies the tag matches `origin/neoslop` HEAD, runs CI, publishes the GitHub Release from `CHANGELOG.md`, and triggers the Coolify deploy.

## Backfilling historical tags (optional)

When creating retroactive tags on older commits before `release.yml` existed:
- Tag the historical commit locally (`git tag -a v0.1.0 <sha> -m "Release v0.1.0"`).
- Push historical tags before pushing the latest `neoslop` tag, or publish their GitHub Releases directly from `neoslop` using the same single source of truth:
  ```bash
  node scripts/changelog.mjs notes --version 0.1.0 > /tmp/notes.md
  gh release create v0.1.0 --title v0.1.0 --notes-file /tmp/notes.md --prerelease
  ```
