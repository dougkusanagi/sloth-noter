import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { touchHover } from './touch-hover.js'

// The dev server sends one request per module (over 580 on each page load), and every E2E test
// opens a new page. The suite runs on this bundle instead: few requests, the development switches of
// the app (`import.meta.env.DEV`) and the React people get, which opens the app much faster.
process.env.NODE_ENV = 'production'

// Some scenarios import or replace a module by its dev server address. Each one is an entry with
// that exact address, so tests get the same instance the app uses. Dependencies come first.
const modules = {
  'node_modules/.vite/deps/@codemirror_view.js': '@codemirror/view',
  'src/storage.js': 'src/storage.js',
  'src/native-image-drop.js': 'src/native-image-drop.js',
  'src/window-state.js': 'src/window-state.js',
  // `.js` at the end: the preview server does not send `.jsx` as JavaScript.
  'src/components/document-outline.jsx.js': 'src/components/document-outline.jsx',
}

/** Puts what each module above uses in another file, so replacing the module replaces only it. */
function isolateModules() {
  const entries = []
  const chunks = new Map()
  return {
    name: 'isolate-test-modules',
    async buildStart() {
      for (const source of Object.values(modules)) {
        const found = await this.resolve(source.startsWith('src/') ? resolve(source) : source)
        entries.push(found.id)
      }
    },
    buildEnd() {
      entries.forEach((entry, index) => {
        const pending = [entry]
        while (pending.length) {
          const id = pending.pop()
          if (chunks.has(id)) continue
          chunks.set(id, entries.includes(id) ? null : `shared-${index}`)
          pending.push(...(this.getModuleInfo(id)?.importedIds ?? []))
        }
      })
    },
    chunkOf: (id) => chunks.get(id),
  }
}
const isolate = isolateModules()

/** Every commit raises the version, and almost every test runs code that mentions it. */
const fixedVersion = {
  name: 'fixed-version',
  enforce: 'pre',
  transform: (_, id) =>
    resolve(id) === resolve('package.json') ? JSON.stringify({ version: '0.0.0' }) : null,
}

export default defineConfig({
  mode: 'development',
  define: { 'import.meta.env.DEV': 'true' },
  // A page missing from the bundle answers 404 instead of opening the app in its place.
  appType: 'mpa',
  plugins: [fixedVersion, isolate],
  css: { postcss: { plugins: [touchHover()] } },
  build: {
    // One folder per port: two runs at the same time do not erase each other's bundle.
    outDir: `node_modules/.cache/sloth-e2e/${process.env.SLOTH_E2E_PORT ?? 'manual'}`,
    emptyOutDir: true,
    minify: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: Infinity,
    rollupOptions: {
      preserveEntrySignatures: 'allow-extension',
      input: { index: 'index.html', 'ime-spike': 'e2e/fixtures/ime-spike.html', ...modules },
      output: {
        // No hashes: `scripts/e2e.mjs` compares a bundle with the previous one, file by file.
        entryFileNames: ({ name }) => (name in modules ? '[name]' : 'assets/[name].js'),
        chunkFileNames: 'assets/[name].js',
        // Tests check and intercept images by their source address.
        assetFileNames: ({ originalFileNames: [path] }) =>
          /^src\/.+\.(png|svg|webp)$/.test(path) ? path : 'assets/[name][extname]',
        manualChunks: (id) => isolate.chunkOf(id),
      },
    },
  },
})
