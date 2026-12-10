import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import Vue from '@vitejs/plugin-vue'
import VueRouter from 'vue-router/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, type Plugin } from 'vite'

const src = fileURLToPath(new URL('./src', import.meta.url))
const iconDir = join(src, 'icons')

// src/icons/<dir>/<name>.svg becomes <symbol id="icon-<dir>-<name>"> in an
// inline sprite at the top of index.html, which the Icon component <use>s.
function iconSprite(): Plugin {
  const sprite = () => readdirSync(iconDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.svg'))
    .sort()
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
    transformIndexHtml: () => [{
      tag: 'svg',
      attrs: { xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': 'true', style: 'position:absolute;width:0;height:0' },
      children: sprite(),
      injectTo: 'body-prepend'
    }],
    configureServer(server) {
      server.watcher.add(iconDir)
      server.watcher.on('all', (_, file) => {
        if (file.startsWith(iconDir) && file.endsWith('.svg')) server.ws.send({ type: 'full-reload' })
      })
    }
  }
}

export default defineConfig(() => {
  return {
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
      {
        // In `./dev` the worker is served without an app-shell cache, so it can
        // be seen in DevTools and cache images and queued writes. Modules are
        // not cached, so an offline reload still needs `npm run preview`.
        name: 'tanaka-dev-worker',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use((request, response, next) => {
            if (request.url?.split('?')[0] !== '/service-worker.js') return next()
            const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
            response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
            response.setHeader('Cache-Control', 'no-cache')
            response.end(`const BUILD_ID = 'dev';\nconst SHELL_FILES = [];\n${worker}`)
          })
        }
      },
      {
        name: 'tanaka-offline-shell',
        apply: 'build',
        generateBundle: {
          order: 'post',
          handler(_, bundle) {
            const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
            const files = ['/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png',
              ...Object.keys(bundle).filter((file) => file.startsWith('assets/')).sort().map((file) => '/' + file)]
            const html = bundle['index.html']
            const version = createHash('sha256')
              .update(JSON.stringify(files))
              .update(html?.type === 'asset' ? html.source : '')
              .update(worker)
              .digest('hex').slice(0, 16)
            this.emitFile({
              type: 'asset',
              fileName: 'service-worker.js',
              source: `const BUILD_ID = ${JSON.stringify(version)};\nconst SHELL_FILES = ${JSON.stringify(files)};\n${worker}`
            })
          }
        }
      }
    ]
  }
})
