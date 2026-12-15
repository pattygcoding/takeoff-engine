import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [react(), tailwindcss()],
  // Playwright runs must not hot-reload mid-test: HMR re-instantiates context modules and crashes open pages.
  server: process.env.PLAYWRIGHT_TEST_SERVER ? { watch: null, hmr: false } : undefined,
  build: {
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // The landing page's lazy-loaded 3D visualizer is the only consumer of the
        // Three.js stack. Isolate its vendor graph into separate chunks so the
        // monolithic three.core.js module no longer pushes a single chunk past the
        // size warning limit, and so the browser can cache and fetch them in parallel.
        codeSplitting: {
          groups: [
            {
              name: 'three-core',
              test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/,
              priority: 30,
            },
            {
              name: 'three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 20,
            },
            {
              name: 'react-three',
              test: /[\\/]node_modules[\\/]@react-three[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
})
