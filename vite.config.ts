import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const server = process.env.SERVER_URL ?? 'http://localhost:3000';
export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: { outDir: '../dist/client', emptyOutDir: true, target: 'es2020', assetsInlineLimit: 0 },
  server: { port: 5173, host: true, proxy: { '/socket.io': { target: server, ws: true }, '/api': server } },
});
