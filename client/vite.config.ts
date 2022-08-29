import * as path from 'path'
import Vue from '@vitejs/plugin-vue'
import { createHtmlPlugin } from 'vite-plugin-html'
import Pages from 'vite-plugin-pages'
import Components from 'unplugin-vue-components/vite'
import { VitePluginFonts } from 'vite-plugin-fonts'
import { createSvgIconsPlugin } from 'vite-plugin-svg-icons'
import { defineConfig, loadEnv } from 'vite'

export default function ({ mode }) {
  process.env = { ...process.env, ...loadEnv(mode, process.cwd()) }
  return defineConfig({
    // @TODO use real base url in production
    server: {
      proxy: {
        '/api': {
          target: `${process.env.VITE_API_URL}/api`,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, '')
        },
        '/auth': {
          target: `${process.env.VITE_API_URL}/auth`,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/auth/, '')
        }
      }
    },
    resolve: {
      preserveSymlinks: true,
      alias: {
        '@': path.resolve(__dirname, './src')
      }
    },
    plugins: [
      Vue(),
      createHtmlPlugin({
        minify: true,
        entry: '/src/main.ts',
        inject: {
          data: {
            icon: mode === 'production' ? 'icon' : 'icon-dev'
          }
        }
      }),
      Components({
        dirs: [path.resolve(__dirname, './src/components')]
      }),
      Pages({
        routeBlockLang: 'yaml'
      }),
      createSvgIconsPlugin({
        iconDirs: [path.resolve(__dirname, './src/icons')],
        symbolId: 'icon-[dir]-[name]'
      }),
      VitePluginFonts({
        google: {
          families: [
            {
              name: 'Sora',
              styles: 'wght@400..600'
            }
          ]
        }
      })
    ]
  })
}
