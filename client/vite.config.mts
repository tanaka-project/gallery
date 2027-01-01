import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import Vue from '@vitejs/plugin-vue'
import VueRouter from 'vue-router/vite'
import Components from 'unplugin-vue-components/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { defineConfig, type Plugin } from 'vite'
import { loadChangelog } from '../scripts/changelog.mjs'

const src = fileURLToPath(new URL('./src', import.meta.url))
const iconDir = join(src, 'icons')
const changelogPath = fileURLToPath(new URL('../CHANGELOG.md', import.meta.url))
const VIRTUAL_CHANGELOG_ID = 'virtual:changelog'
const RESOLVED_CHANGELOG_ID = '\0' + VIRTUAL_CHANGELOG_ID
const VIRTUAL_ICONS_ID = 'virtual:icons'
const RESOLVED_ICONS_ID = '\0' + VIRTUAL_ICONS_ID

function clientChangelog() {
  const { latestVersion, releases } = loadChangelog(changelogPath)
  return {
    latestVersion,
    releases: releases.map(({ version, date, note, sections }) => ({ version, date, note, sections })),
  }
}

function changelogPlugin(): Plugin {
  return {
    name: 'tanaka-changelog',
    resolveId(id) {
      if (id === VIRTUAL_CHANGELOG_ID) return RESOLVED_CHANGELOG_ID
    },
    load(id) {
      if (id !== RESOLVED_CHANGELOG_ID) return
      const { latestVersion, releases } = clientChangelog()
      return [
        `export const currentVersion = ${JSON.stringify(latestVersion)};`,
        `export const releases = ${JSON.stringify(releases)};`,
      ].join('\n')
    },
    configureServer(server) {
      server.watcher.add(changelogPath)
      const reload = (file: string) => {
        if (file !== changelogPath) return
        const mod = server.moduleGraph.getModuleById(RESOLVED_CHANGELOG_ID)
        if (mod) server.moduleGraph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('change', reload)
      server.watcher.on('add', reload)
    }
  }
}

// src/icons/<dir>/<name>.svg becomes <symbol id="icon-<dir>-<name>"> in an
// inline sprite at the top of index.html, which the Icon component <use>s.
function iconSprite(): Plugin {
  const list = () => readdirSync(iconDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.svg'))
    .sort()
  const sprite = () => list()
    .map((file) => {
      const id = 'icon-' + file.slice(0, -4).split(sep).join('-')
      const svg = readFileSync(join(iconDir, file), 'utf8')
      const [, attributes = '', body = ''] = svg.match(/<svg([^>]*)>([\s\S]*)<\/svg>/) ?? []
      const kept = attributes.replace(/\s(width|height|xmlns(:\w+)?)="[^"]*"/g, '')
      return `<symbol id="${id}"${kept}>${body.trim()}</symbol>`
    })
    .join('')
  return {
    name: 'tanaka-icon-sprite',
    resolveId(id) {
      if (id === VIRTUAL_ICONS_ID) return RESOLVED_ICONS_ID
    },
    load(id) {
      if (id !== RESOLVED_ICONS_ID) return
      const names = list().map((file) => file.slice(0, -4).split(sep).join('/'))
      return `export const iconPaths = ${JSON.stringify(names)};`
    },
    transformIndexHtml: () => [{
      tag: 'svg',
      attrs: { xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': 'true', style: 'position:absolute;width:0;height:0' },
      children: sprite(),
      injectTo: 'body-prepend'
    }],
    configureServer(server) {
      server.watcher.add(iconDir)
      server.watcher.on('all', (_, file) => {
        if (file.startsWith(iconDir) && file.endsWith('.svg')) {
          const mod = server.moduleGraph.getModuleById(RESOLVED_ICONS_ID)
          if (mod) server.moduleGraph.invalidateModule(mod)
          server.ws.send({ type: 'full-reload' })
        }
      })
    }
  }
}

export default defineConfig(({ command }) => {
  const bugsinkToken = process.env.BUGSINK_AUTH_TOKEN
  const releaseVersion = loadChangelog(changelogPath).latestVersion
  return {
    build: {
      sourcemap: bugsinkToken ? true : undefined
    },
    server: {
      // ./dev --lan sets these so a phone gets a secure context (WebCrypto).
      https: process.env.TANAKA_DEV_CERT && process.env.TANAKA_DEV_KEY
        ? { cert: readFileSync(process.env.TANAKA_DEV_CERT), key: readFileSync(process.env.TANAKA_DEV_KEY) }
        : undefined,
      proxy: {
        '/tanaka-api': { target: 'http://127.0.0.1:8081' }
      }
    },
    optimizeDeps: {
      include: ['zen-bridge']
    },
    resolve: {
      alias: { '@': src }
    },
    plugins: [
      VueRouter({
        routeBlockLang: 'yaml',
        exclude: command === 'build' ? ['src/pages/kitchen/nakata.vue'] : [],
        dts: false,
        // The home gallery ships in the entry chunk; other pages load on demand.
        importMode: (file) => file === join(src, 'pages', 'index.vue') ? 'sync' : 'async'
      }),
      Vue(),
      {
        name: 'tanaka-favicon',
        transformIndexHtml: {
          order: 'pre',
          handler(html, { server }) {
            return html.replaceAll('%TANAKA_ICON%', server ? 'icon-dev' : 'icon')
          }
        }
      },
      Components({ dirs: ['src/components'], dts: 'components.d.ts' }),
      iconSprite(),
      changelogPlugin(),
      {
        name: 'tanaka-offline-shell',
        apply: 'build',
        generateBundle: {
          order: 'post',
          handler(_, bundle) {
            const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
            const files = ['/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png',
              ...Object.keys(bundle).filter((file) => file.startsWith('assets/') && !file.endsWith('.map')).sort().map((file) => '/' + file)]
            const html = bundle['index.html']
            const version = createHash('sha256')
              .update(JSON.stringify(files))
              .update(html?.type === 'asset' ? html.source : '')
              .update(worker)
              .digest('hex').slice(0, 16)
            this.emitFile({
              type: 'asset',
              fileName: 'service-worker.js',
              source: `const RELEASES = ${JSON.stringify(clientChangelog().releases)};\nconst BUILD_ID = ${JSON.stringify(version)};\nconst SHELL_FILES = ${JSON.stringify(files)};\n${worker}`
            })
          }
        }
      },
      ...(bugsinkToken
        ? [
            sentryVitePlugin({
              org: 'bugsinkhasnoorgs',
              project: 'tanaka-client',
              url: 'https://tanaka-bugs.ovi.moe',
              authToken: bugsinkToken,
              release: { name: `tanaka@${releaseVersion}` },
              sourcemaps: {
                filesToDeleteAfterUpload: ['./dist/**/*.map'],
              },
            }),
          ]
        : [])
    ]
  }
})
