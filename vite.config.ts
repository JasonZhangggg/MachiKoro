import { defineConfig } from 'vite';

const wsTarget = process.env.HL_WS_TARGET ?? 'ws://localhost:8787';

export default defineConfig({
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { proxy: { '/ws': { target: wsTarget, ws: true } } },
});
