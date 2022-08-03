import * as path from 'path'
import Vue from '@vitejs/plugin-vue'
import Pages from 'vite-plugin-pages'
import Components from 'unplugin-vue-components/vite'
import { VitePluginFonts } from 'vite-plugin-fonts'
import { createSvgIconsPlugin } from 'vite-plugin-svg-icons'
import { defineConfig, loadEnv } from 'vite'

export default function ({ mode }) {
  process.env = { ...process.env, ...loadEnv(mode, process.cwd()) }
  return defineConfig({
    server: {
      proxy: {
        '/api': {
          target: `${process.env.VITE_API_URL}/api`,
          rewrite: (path) => path.replace(/^\/api/, '')
        },
        '/auth': {
          target: `${process.env.VITE_API_URL}/auth`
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
      Components({
        dirs: [path.resolve(__dirname, './src/components')]
      }),
      Pages(),
      createSvgIconsPlugin({
        iconDirs: [path.resolve(__dirname, './src/icons')],
        symbolId: 'icon-[dir]-[name]'
      }),
      VitePluginFonts({
        google: {
          families: [
            {
              name: 'IBM Plex Mono'
            },
            {
              name: 'IBM Plex Sans',
              styles: 'wght@400;600'
            },
            {
              name: 'Josefin Sans',
              styles: 'wght@400..700'
            }
          ]
        }
      })
    ]
  })
}
