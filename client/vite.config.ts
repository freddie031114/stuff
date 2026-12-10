import { defineConfig } from 'vite';

const target = process.env.VITE_SERVER ?? 'http://localhost:8787';
export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': target,
      '/admin': target,
      '/ws': { target: target.replace('http', 'ws'), ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1500, rollupOptions: { input: { main: 'index.html', town: 'town.html' } } },
});
