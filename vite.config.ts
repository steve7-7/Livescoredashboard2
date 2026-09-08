import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import { generateSitemap } from './src/utils/sitemapGenerator'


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

function sitemapGenerator() {
  return {
    name: 'sitemap-generator',
    writeBundle() {
      const sitemap = generateSitemap()
      fs.mkdirSync(path.resolve(__dirname, 'dist'), { recursive: true })
      fs.writeFileSync(path.resolve(__dirname, 'dist', 'sitemap.xml'), sitemap)
    },
  }
}

export default defineConfig({
  plugins: [
    figmaAssetResolver(),
    sitemapGenerator(),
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
})
