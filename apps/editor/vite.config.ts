import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const localCrmOrigins = 'http://localhost:5174,http://127.0.0.1:5174';
  const origins = env.VITE_HOST_ORIGINS ?? (mode === 'development' ? localCrmOrigins : '');
  const parents = origins.split(',').filter(Boolean).map(value => {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value.trim()) throw new Error('Expected an exact host origin');
    return url.origin;
  });
  const headers = { 'Content-Security-Policy': "frame-ancestors " + (parents.join(' ') || "'self'") };
  return {
    define: { 'import.meta.env.VITE_HOST_ORIGINS': JSON.stringify(parents.join(',')) },
    plugins: [react()],
    server: { headers, port: 5173, proxy: {
      '/api': { target: 'http://127.0.0.1:4000', rewrite: (path: string) => path.replace(/^\/api/, '') }
    } },
    preview: { headers }
  };
});
