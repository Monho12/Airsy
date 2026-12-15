import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Локал хөгжүүлэлтэд `/api`-г хаашаа дамжуулах (D132). Production-д frontend ба API нэг Worker-т тул прокси
 * хэрэггүй. Анхдагч — deploy хийсэн Worker; локал Worker (`npm run dev:api`) ашиглах бол
 * `API_PROXY_TARGET=http://127.0.0.1:8787 npm run dev`.
 */
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'https://aeris-api.oorgilmojo.workers.dev';

export default defineConfig({
  plugins: [react()],
  server: {
    // `ws: true` — шууд холболтын WebSocket (`/api/buildings/:id/ws`, D110) ч дамжина
    proxy: { '/api': { target: apiProxyTarget, changeOrigin: true, ws: true } },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // Тестийн орчныг тестийн төрлөөр салгана (D41). Domain тест DOM болон UI setup-ийг хэзээ ч ачаалахгүй.
    projects: [
      {
        extends: true,
        test: {
          name: 'domain',
          // domain/** ба src/test/domain/**-ийн бүх тест энд — өргөтгөлөөс үл хамааран node орчинд (D41).
          include: ['src/domain/**/*.test.{ts,tsx}', 'src/test/domain/**/*.test.{ts,tsx}'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          include: ['src/**/*.test.{ts,tsx}'],
          // domain project-ийн include-тэй яг ижил — тест хоёр project-д давхар орохгүй, аль нэгээс нь алдахгүй.
          exclude: ['src/domain/**', 'src/test/domain/**'],
          environment: 'jsdom',
          setupFiles: ['./src/test/ui/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          // Backend (Cloudflare Worker)-ийн тест: барилгын өгөгдөл (D106), D1 дээрх API (D107)
          name: 'api',
          include: ['api-worker/src/**/*.test.ts', 'api-worker/test/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'tooling',
          include: ['tooling/**/*.test.ts'],
          exclude: ['tooling/fixtures/**'],
          environment: 'node',
        },
      },
    ],
  },
});
