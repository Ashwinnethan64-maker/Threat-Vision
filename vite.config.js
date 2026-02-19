import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    // Cytoscape.js is large — raise the warning limit so CI doesn't treat it as an error
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      onwarn(warning, warn) {
        // Suppress eval() warnings from cytoscape internals (safe, client-only)
        if (warning.code === 'EVAL') return
        // Suppress circular dependency noise from third-party packages
        if (warning.code === 'CIRCULAR_DEPENDENCY') return
        warn(warning)
      },
    },
  },
})
