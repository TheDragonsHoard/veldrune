import react from '@vitejs/plugin-react'
import { createReadStream, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const fromModules = (path: string) => fileURLToPath(new URL(`./node_modules/${path}`, import.meta.url))

/**
 * Receipt reading (tesseract.js) needs a worker, an engine and English language
 * data. Instead of the library's default CDN, they're served from /ocr/ on
 * Veldrune itself, so receipts can be read offline and nothing depends on a third
 * party. Copied from node_modules at build time; nothing large lives in the repo.
 * Each phone downloads one engine: the newest its processor supports.
 */
export const OCR_FILES: Record<string, string> = {
  'worker.min.js': fromModules('tesseract.js/dist/worker.min.js'),
  'tesseract-core-lstm.wasm.js': fromModules('tesseract.js-core/tesseract-core-lstm.wasm.js'),
  'tesseract-core-simd-lstm.wasm.js': fromModules('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  'tesseract-core-relaxedsimd-lstm.wasm.js': fromModules('tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js'),
  'eng.traineddata.gz': fromModules('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
}

export function ocrFiles(): Plugin {
  return {
    name: 'veldrune-ocr-files',
    // npm run dev: served straight from node_modules
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0]
        const source = OCR_FILES[name]
        if (!source) return next()
        res.setHeader('Content-Type', name.endsWith('.gz') ? 'application/gzip' : 'text/javascript')
        createReadStream(source).pipe(res)
      })
    },
    // npm run build: copied into dist/ocr/
    generateBundle() {
      for (const [name, source] of Object.entries(OCR_FILES)) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(source) })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), ocrFiles()],
  // The release named in error reports (lib/errorReport.ts): Vercel's commit, else 'local'
  define: {
    __APP_RELEASE__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local'),
  },
  build: {
    rolldownOptions: {
      output: {
        // Pages are already split (App.tsx loads them on demand). These groups keep the
        // big libraries in their own files, which change rarely, so browsers can keep
        // them cached across deploys instead of downloading them with every update.
        // motion has no group: its animation features load later (lib/motionFeatures.ts),
        // and a group would pull them into the first download.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/, priority: 40 },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 30 },
            { name: 'ui-kit', test: /node_modules[\\/](@radix-ui|@floating-ui|lucide-react|@tanstack)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
})
