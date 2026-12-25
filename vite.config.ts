import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite serves only the local UI. Tauri points its WebView at this dev server
// in development and at ../dist in release builds.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/.toolchain/**',
        '**/reference/**',
        '**/artifacts/**',
        '**/test-results/**',
      ],
    },
  },
  build: {
    target: 'chrome110',
    sourcemap: false,
  },
});
