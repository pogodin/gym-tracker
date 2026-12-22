import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, createReadStream } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'copy-wasm',
      configureServer(server) {
        // Serve sql-wasm.wasm from node_modules during dev
        server.middlewares.use((req, res, next) => {
          if (req.url?.includes('sql-wasm.wasm')) {
            const wasmPath = join(__dirname, 'node_modules/sql.js/dist/sql-wasm.wasm')
            res.setHeader('Content-Type', 'application/wasm')
            createReadStream(wasmPath).pipe(res)
            return
          }
          next()
        })
      },
      buildStart() {
        // Copy sql.js WASM file to public for production build
        copyFileSync(
          join(__dirname, 'node_modules/sql.js/dist/sql-wasm.wasm'),
          join(__dirname, 'public/sql-wasm.wasm')
        )
      }
    }
  ],
  build: {
    // Vite 8 raised its default to 2026 browsers. An Android phone can have an older WebView, so keep
    // the browsers the app was built for before.
    target: ['es2020', 'chrome87', 'edge88', 'firefox78', 'safari14'],
  },
  optimizeDeps: {
    exclude: ['jeep-sqlite', '@capacitor-community/sqlite']
  }
})
