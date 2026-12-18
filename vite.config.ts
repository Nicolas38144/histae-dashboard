import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const developmentStorageOrigins = 'http://storage.histae.localhost:8333 http://127.0.0.1:8333';
const developmentCsp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
  + `img-src 'self' data: https: ${developmentStorageOrigins}; connect-src 'self' ws:; font-src 'self' data:; `
  + "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());

  return {
    plugins: [react(), {
      name: 'histae-development-photo-csp',
      transformIndexHtml(html) {
        return mode === 'development'
          ? html.replace("img-src 'self' data: https:", `img-src 'self' data: https: ${developmentStorageOrigins}`)
          : html;
      },
    }],
    server: {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Security-Policy': developmentCsp,
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
      },
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'http://localhost:8080',
          changeOrigin: true,
          configure(proxy) {
            proxy.on('proxyRes', response => {
              if (response.statusCode === 401) delete response.headers['set-cookie'];
            });
          },
        }
      }
    },
    build: { sourcemap: false },
  };
});
