import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// API cookie sessiyasi va CSRF tekshiruvi admin panel manzilini (ADMIN_ORIGINS) biladi:
// ishlab chiqishda u http://localhost:5173, shuning uchun port qat'iy.
const PORT = 5173;

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  build: {
    target: ['chrome111', 'edge111', 'firefox111', 'safari15'],
    // Qobiq (React + Ant Design asosiy komponentlari) ~260 KB gzip; bo'lim sahifalari alohida bo'laklarda (lazy)
    chunkSizeWarningLimit: 900,
  },
});
