import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Marca de compilación: dónde se compiló (GitHub Pages, Render o local) y con qué versión del código
const BUILD = `${process.env.GITHUB_ACTIONS ? 'gh' : process.env.RENDER ? 'render' : 'local'}-${(process.env.GITHUB_SHA || process.env.RENDER_GIT_COMMIT || 'dev').slice(0, 7)}`;

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  // variables VITE_* desde el .env de la raíz del proyecto
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  resolve: {
    alias: {
      '@vida/shared': fileURLToPath(new URL('../shared/src/index.js', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/socket.io': { target: 'http://localhost:3001', ws: true },
    },
  },
  worker: { format: 'es' },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
      output: {
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
});
