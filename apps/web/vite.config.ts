import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  return {
    plugins: [react()],
    // scripts/build.mjs đọc manifest để gợi ý tải trước mã của từng trang (TK-24).
    build: { manifest: true },
    server: {
      host: '127.0.0.1',
      port: Number(env.WEB_PORT || 5173),
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${env.PORT || 3000}` },
    },
  };
});
