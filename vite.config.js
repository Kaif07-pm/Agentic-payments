import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    wasm(),
    nodePolyfills({
      include: ['crypto', 'os', 'stream', 'events', 'util', 'url']
    })
  ],
  resolve: {
    alias: [
      { find: /^fs$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^fs\/promises$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^vm$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^http$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^path$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^child_process$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^readline$/, replacement: path.resolve(__dirname, './src/empty.js') },
      { find: /^process$/, replacement: path.resolve(__dirname, './src/empty.js') }
    ]
  }
})
