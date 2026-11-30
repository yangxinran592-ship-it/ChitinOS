import { defineConfig } from 'vitest/config';

// GitHub Pages 以 https://<user>.github.io/ChitinOS/ 提供站点。
// dev / preview 也使用同一 base，保证本地路径与线上一致：http://localhost:5173/ChitinOS/
export default defineConfig({
  base: '/ChitinOS/',
  optimizeDeps: {
    // MuJoCo 的 Emscripten 胶水代码通过 import.meta.url 定位 .wasm，预打包会破坏这一路径。
    exclude: ['@mujoco/mujoco'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
});
