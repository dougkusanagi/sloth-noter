import { defineConfig } from 'vite'
import { touchHover } from './touch-hover.js'

export default defineConfig({
  css: { postcss: { plugins: [touchHover()] } },
  server: {
    watch: {
      ignored: ['**/src-tauri/**', '**/server/.wrangler/**'],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('@codemirror')) return 'codemirror'
          if (id.includes('@dnd-kit')) return 'dnd-kit'
          if (id.includes('lucide-react')) return 'lucide'
          if (
            id.includes('react-markdown') ||
            id.includes('remark') ||
            id.includes('unified') ||
            id.includes('mdast') ||
            id.includes('micromark')
          ) {
            return 'markdown'
          }
          if (id.includes('react-dom') || id.includes('/react/')) return 'react-vendor'
        },
      },
    },
  },
})
