import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import Vue from '@vitejs/plugin-vue'
import Pages from 'vite-plugin-pages'
import Components from 'unplugin-vue-components/vite'
import { createSvgIconsPlugin } from 'vite-plugin-svg-icons'
import { defineConfig } from 'vite'

const src = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig(() => {
  return {
    server: {
      proxy: {
        '/tanaka-api': { target: 'http://127.0.0.1:8081' }
      }
    },
    optimizeDeps: {
      include: ['animejs', 'zen-bridge']
    },
    resolve: {
      alias: { '@': src }
    },
    plugins: [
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
      Pages({ routeBlockLang: 'yaml' }),
      Components({ dirs: ['src/components'], dts: 'components.d.ts' }),
      createSvgIconsPlugin({
        iconDirs: [fileURLToPath(new URL('./src/icons', import.meta.url))],
        symbolId: 'icon-[dir]-[name]'
      }),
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
