import { defineConfig, loadEnv } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import { generateSitemap } from './src/utils/sitemapGenerator'
import { SITE_URL } from './src/utils/siteUrl'


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

function sitemapGenerator(siteUrl: string) {
  return {
    name: 'sitemap-generator',
    writeBundle() {
      const sitemap = generateSitemap(siteUrl)
      fs.mkdirSync(path.resolve(__dirname, 'dist'), { recursive: true })
      fs.writeFileSync(path.resolve(__dirname, 'dist', 'sitemap.xml'), sitemap)
    },
  }
}

export default defineConfig(({ mode }) => {
  // VITE_SITE_URL optionally overrides the canonical domain used by
  // src/utils/siteUrl.ts — and therefore the sitemap, og:url and canonical
  // links. This plugin runs in Node, where import.meta.env is undefined, so
  // loadEnv is the only way to see the .env values at build time.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const siteUrl = env.VITE_SITE_URL || SITE_URL

  return {
    plugins: [
      figmaAssetResolver(),
      sitemapGenerator(siteUrl),
      // The React and Tailwind plugins are both required for Make, even if
      // Tailwind is not being actively used – do not remove them
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        // Alias @ to the src directory
        '@': path.resolve(__dirname, './src'),
      },
    },

    server: {
      // Bind all interfaces so the sandbox dev server is reachable through the
      // Arena live-preview proxy (Vite defaults to localhost, which is not).
      host: '0.0.0.0',
      // Allow the Arena live-preview host (and any other remote dev host)
      allowedHosts: true,
    },

    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            // Vendor chunk for the animation library (used by SureBets, hero, nav)
            'vendor-motion': ['motion'],
          },
        },
      },
    },

    // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
    assetsInclude: ['**/*.svg', '**/*.csv'],
  }
})
